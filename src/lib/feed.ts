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
import {
	organizationChannel,
	post,
	postConcept,
	reaction,
} from "#/db/schema/workspace.ts";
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
import { references } from "#/lib/ontology.ts";
import {
	visibleChannel,
	visiblePost,
} from "#/server/authorization/workspace.ts";
import { openWorkspace } from "#/server/context.ts";
import { appError } from "#/server/errors.ts";
import { notify } from "#/server/realtime.ts";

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
		const { db, user, core, workspace } = await openWorkspace(
			data.organizationId,
		);
		const allowed = visiblePost(workspace);
		const roots = await db
			.select({ id: post.id })
			.from(post)
			.where(
				and(
					isNull(post.rootId),
					allowed,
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
			.where(and(allowed, or(inArray(post.id, ids), inArray(post.rootId, ids))))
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
		const { db, user, workspace } = await openWorkspace(data.organizationId);
		const { target, body } = data;
		const concepts = references(body);
		// Check permissions and inherit the parent's channel in the write itself.
		const author = sql`${user.id}, ${user.name}, ${body}, ${post.createdAt.default}`;
		const write = db
			.insert(post)
			.select(
				target.kind === "channel"
					? sql`
			select null, id, null, null, ${author} from ${organizationChannel}
			where id = ${target.channelId} and ${visibleChannel(workspace) ?? sql`1`}
		`
					: sql`
			select null, channel_id, id, coalesce(root_id, id), ${author}
			from ${post} where id = ${target.parentId} and body <> '' and ${visiblePost(workspace)}
		`,
			)
			.returning({ id: post.id, channelId: post.channelId });
		// Capture the source id once, before inserting any edges. A denied
		// insert changes zero rows and must not link to a previous post.
		const [created] = concepts.length
			? (
					await db.batch([
						write,
						db.insert(postConcept).select(sql`
				with source as materialized (select last_insert_rowid() as id where changes() = 1)
				select source.id, value ->> 'kind', value ->> 'key', value ->> 'label'
				from source, json_each(${JSON.stringify(concepts)})
			`),
					])
				)[0]
			: await write;
		if (!created) {
			if (target.kind === "channel")
				throw appError("CHANNEL_NOT_FOUND", 404, "Channel not found.");
			throw appError("POST_NOT_FOUND", 404, "Post not found.");
		}
		await notify(workspace, {
			type: "feed.changed",
			channelId: created.channelId,
		});
		return postId.parse(created.id);
	});

export const deletePost = createServerFn({ method: "POST" })
	.validator(z.object({ organizationId: workspaceId, postId }))
	.handler(async ({ data }) => {
		const { db, user, workspace } = await openWorkspace(data.organizationId);
		const owned = and(
			eq(post.id, data.postId),
			eq(post.authorId, user.id),
			visiblePost(workspace),
		);
		// Empty bodies are reserved for deleted parents (newPost rejects them).
		// Keep only the links needed by surviving replies. Deleting a parent
		// directly would cascade to other people's comments.
		const [, , [removed]] = await db.batch([
			db
				.delete(postConcept)
				.where(
					inArray(
						postConcept.postId,
						db.select({ id: post.id }).from(post).where(owned),
					),
				),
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
				.returning({ channelId: post.channelId }),
			// Prune the leaf and walk up through deleted, now childless parents.
			db.delete(post).where(sql`id in (
				with recursive empty_branch(id, parent_id) as (
					select id, parent_id from post
					where id = ${data.postId} and body = ''
						and ${visiblePost(workspace)}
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
		await notify(workspace, {
			type: "feed.changed",
			channelId: removed.channelId,
		});
	});

export const setReaction = createServerFn({ method: "POST" })
	.validator(reactionChange)
	.handler(async ({ data }) => {
		const { db, user, workspace } = await openWorkspace(data.organizationId);
		const { postId, emoji, active } = data;
		const accessible = sql`select id from ${post}
			where id = ${postId} and body <> '' and ${visiblePost(workspace)}`;
		const change = active
			? sql`
			insert into ${reaction} (post_id, user_id, emoji)
			select id, ${user.id}, ${emoji} from ${post}
			where id = ${postId} and body <> '' and ${visiblePost(workspace)}
			on conflict do update set emoji = excluded.emoji
		`
			: sql`
			delete from ${reaction} where post_id in (${accessible})
			and user_id = ${user.id} and emoji = ${emoji}
		`;
		const changed = await db.get<{ channel_id: string }>(sql`
			${change} returning (select channel_id from ${post} where id = ${postId}) as channel_id
		`);
		if (changed)
			await notify(workspace, {
				type: "feed.changed",
				channelId: changed.channel_id,
			});
		else if (active) throw appError("POST_NOT_FOUND", 404, "Post not found.");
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
	});
}
