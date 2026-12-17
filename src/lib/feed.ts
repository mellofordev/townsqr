import { infiniteQueryOptions } from "@tanstack/react-query";
import { createServerFn } from "@tanstack/react-start";
import {
	and,
	asc,
	count,
	desc,
	eq,
	inArray,
	isNull,
	lt,
	or,
	sql,
} from "drizzle-orm";
import { z } from "zod";
import { organizationChannel, post, reaction } from "#/db/schema/workspace.ts";
import { user as account } from "#/db/schema.ts";
import {
	channelId,
	emoji,
	feedPage,
	newPost,
	type PostId,
	postId,
	reactionChange,
	workspaceId,
} from "#/lib/model.ts";
import { openWorkspace } from "#/server/context.ts";
import { appError } from "#/server/errors.ts";

const pageSize = 20;

const row = z.object({
	id: postId,
	channelId,
	parentId: postId.nullable(),
	body: z.string().nullable(),
	canDelete: z.boolean(),
	authorName: z.string(),
	createdAt: z.date(),
	emoji: emoji.nullable(),
	count: z.int().nonnegative(),
	mine: z.boolean(),
});

type Row = z.infer<typeof row>;
export type Post = Omit<Row, "emoji" | "mine" | "count"> & {
	reactions: {
		emoji: NonNullable<Row["emoji"]>;
		count: number;
		mine: boolean;
	}[];
};

export type Conversation = Post & {
	replies: Conversation[];
	commentCount: number;
};

// The database assigns increasing IDs, so a parent always precedes its children.
export function conversations(posts: Post[]) {
	const entries = new Map<PostId, Conversation>();
	const roots: Conversation[] = [];
	for (const post of posts) {
		const entry = { ...post, replies: [], commentCount: 0 };
		entries.set(post.id, entry);
		if (post.parentId === null) roots.push(entry);
		else entries.get(post.parentId)?.replies.push(entry);
	}
	// Count replies from the leaves up, excluding deleted placeholders.
	for (const child of Array.from(entries.values()).reverse()) {
		if (child.parentId === null) continue;
		const parent = entries.get(child.parentId);
		if (parent)
			parent.commentCount += child.commentCount + Number(child.body !== null);
	}
	return roots.reverse();
}

function collectPosts(rows: Row[]) {
	const posts = new Map<PostId, Post>();
	for (const { emoji, mine, count, ...message } of rows) {
		let entry = posts.get(message.id);
		if (!entry) {
			entry = { ...message, reactions: [] };
			posts.set(message.id, entry);
		}
		if (emoji) entry.reactions.push({ emoji, count, mine });
	}
	return Array.from(posts.values());
}

export const getFeed = createServerFn({ method: "GET" })
	.validator(feedPage)
	.handler(async ({ data }) => {
		const { db, user, core } = await openWorkspace(data.organizationId);
		const roots = await db
			.select({ id: post.id })
			.from(post)
			.where(
				and(
					isNull(post.rootId),
					data.postId ? eq(post.id, data.postId) : undefined,
					data.channelId ? eq(post.channelId, data.channelId) : undefined,
					data.before ? lt(post.id, data.before) : undefined,
				),
			)
			.orderBy(desc(post.id))
			.limit(pageSize + 1);
		const ids = roots.slice(0, pageSize).map((root) => postId.parse(root.id));
		const before = roots.length > pageSize ? ids.at(-1) : undefined;
		if (!ids.length) return { posts: [], before: null };
		const rows = await db
			.select({
				id: post.id,
				channelId: post.channelId,
				parentId: post.parentId,
				body: sql<string | null>`nullif(${post.body}, '')`,
				authorId: post.authorId,
				canDelete: sql`${post.authorId} = ${user.id}`.mapWith(Boolean),
				authorName: post.authorName,
				createdAt: post.createdAt,
				emoji: reaction.emoji,
				count: count(reaction.userId),
				mine: sql`coalesce(max(${reaction.userId} = ${user.id}), 0)`.mapWith(
					Boolean,
				),
			})
			.from(post)
			.leftJoin(reaction, eq(reaction.postId, post.id))
			.where(or(inArray(post.id, ids), inArray(post.rootId, ids)))
			.groupBy(post.id, reaction.emoji)
			.orderBy(asc(post.id), asc(reaction.emoji));
		// Resolve current display names in one lookup, keeping account IDs private.
		const idsToResolve = [...new Set(rows.map((r) => r.authorId))].filter(
			(id) => id && id !== user.id,
		);
		const authors = idsToResolve.length
			? await core
					.select({ id: account.id, name: account.name })
					.from(account)
					.where(
						sql`${account.id} in (select value from json_each(${JSON.stringify(idsToResolve)}))`,
					)
			: [];
		const names = new Map(authors.map(({ id, name }) => [id, name]));
		names.set(user.id, user.name);
		const messages = rows.map(({ authorId, ...message }) => ({
			...message,
			authorName: names.get(authorId) ?? message.authorName,
		}));
		return {
			posts: collectPosts(row.array().parse(messages)),
			before: before ?? null,
		};
	});

export const publish = createServerFn({ method: "POST" })
	.validator(newPost)
	.handler(async ({ data }) => {
		const { db, user } = await openWorkspace(data.organizationId);
		const { target, body } = data;
		const author = { authorId: user.id, authorName: user.name, body };
		if (target.kind === "channel") {
			const channel = await db
				.select({ id: organizationChannel.id })
				.from(organizationChannel)
				.where(eq(organizationChannel.id, target.channelId))
				.get();
			if (!channel)
				throw appError("CHANNEL_NOT_FOUND", 404, "Channel not found.");
			const [created] = await db
				.insert(post)
				.values({ ...author, channelId: channel.id })
				.returning({ id: post.id });
			return postId.parse(created.id);
		}
		// Check the parent and inherit its channel in the same write. It may
		// have been deleted while the reply composer was open.
		const created = await db.get<{ id: number }>(sql`
			insert into ${post} (channel_id, parent_id, root_id, author_id, author_name, body)
			select channel_id, id, coalesce(root_id, id), ${user.id}, ${user.name}, ${body}
			from ${post} where id = ${target.parentId} and body <> ''
			returning id
		`);
		if (!created) throw appError("POST_NOT_FOUND", 404, "Post not found.");
		return postId.parse(created.id);
	});

export const deletePost = createServerFn({ method: "POST" })
	.validator(z.object({ organizationId: workspaceId, postId }))
	.handler(async ({ data }) => {
		const { db, user } = await openWorkspace(data.organizationId);
		const owned = and(eq(post.id, data.postId), eq(post.authorId, user.id));
		// Empty bodies are reserved for deleted parents (newPost rejects them).
		// Keep only the links needed by surviving replies. Deleting a parent
		// directly would cascade to other people's comments.
		const [, [removed]] = await db.batch([
			db
				.delete(reaction)
				.where(
					inArray(
						reaction.postId,
						db.select({ id: post.id }).from(post).where(owned),
					),
				),
			db
				.update(post)
				.set({ body: "", authorId: "", authorName: "" })
				.where(owned)
				.returning({ id: post.id }),
			// Prune the leaf and walk up through deleted, now childless parents.
			db.delete(post).where(sql`id in (
				with recursive empty_branch(id, parent_id) as (
					select id, parent_id from post
					where id = ${data.postId} and body = ''
						and not exists (select 1 from post where parent_id = ${data.postId})
					union all
					select p.id, p.parent_id from post p
					join empty_branch child on child.parent_id = p.id
					where p.body = '' and not exists (
						select 1 from post where parent_id = p.id and id <> child.id
					)
				)
				select id from empty_branch
			)`),
		]);
		if (!removed) throw appError("POST_NOT_FOUND", 404, "Post unavailable.");
	});

export const setReaction = createServerFn({ method: "POST" })
	.validator(reactionChange)
	.handler(async ({ data }) => {
		const { db, user } = await openWorkspace(data.organizationId);
		const { postId, emoji, active } = data;
		if (active) {
			const message = await db.get(sql`
				insert into ${reaction} (post_id, user_id, emoji)
				select id, ${user.id}, ${emoji} from ${post}
				where id = ${postId} and body <> ''
				on conflict do update set emoji = excluded.emoji
				returning post_id
			`);
			if (!message) throw appError("POST_NOT_FOUND", 404, "Post not found.");
		} else {
			await db
				.delete(reaction)
				.where(
					and(
						eq(reaction.postId, postId),
						eq(reaction.userId, user.id),
						eq(reaction.emoji, emoji),
					),
				);
		}
	});

const firstPage: PostId | null = null;
export function feedOptions(
	scope: Omit<z.infer<typeof feedPage>, "before"> & { userId: string },
) {
	const { organizationId, channelId, userId, postId } = scope;
	return infiniteQueryOptions({
		queryKey: ["feed", userId, organizationId, channelId, postId],
		initialPageParam: firstPage,
		queryFn: ({ pageParam }) =>
			getFeed({
				data: { organizationId, channelId, postId, before: pageParam },
			}),
		getNextPageParam: (last) => last.before,
		refetchInterval: 10_000,
	});
}
