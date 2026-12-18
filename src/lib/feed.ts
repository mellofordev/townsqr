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
import { post, postConcept, reaction } from "#/db/schema/workspace.ts";

import { maxFiles } from "#/lib/attachments.ts";
import {
	channelId,
	channelTarget,
	draft,
	feedPage,
	includesMention,
	newPost,
	type PostId,
	postId,
	reactionChange,
	workspaceId,
} from "#/lib/model.ts";
import { collectPosts, townStatusFor } from "#/lib/posts.ts";
import { workspaceKeys } from "#/lib/query-keys.ts";
import { visiblePost } from "#/server/authorization/workspace.ts";
import { openWorkspace } from "#/server/context.ts";
import { appError } from "#/server/errors.ts";
import { authorProfiles, channelPeople } from "#/server/people.ts";
import { removeFiles, storeFiles } from "#/server/post-media.ts";
import { findDestination, insertPost } from "#/server/post-write.ts";
import { notify, townCounts } from "#/server/realtime.ts";

const pageSize = 20;

export const getFeed = createServerFn({ method: "GET" })
	.validator(feedPage)
	.handler(async ({ data }) => {
		const scope = await openWorkspace(data.organizationId);
		const { db, user, workspace } = scope;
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
				body: sql<
					string | null
				>`case when ${post.authorId} <> '' then ${post.body} end`,
				attachments: post.attachments,
				mentions: post.mentions,
				town: post.town,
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
		const [profiles, counts] = await Promise.all([
			authorProfiles(scope, rows),
			rows.some((row) => row.town) ? townCounts(workspace.id) : null,
		]);
		const messages = rows.map(({ authorId, town, ...message }) => {
			const profile = profiles.get(authorId);
			return {
				...message,
				town: town ? townStatusFor(counts, message.id) : undefined,
				authorName: profile?.name ?? message.authorName,
				authorImage: profile?.image,
			};
		});
		return {
			posts: collectPosts(messages),
			before: before ?? null,
		};
	});

export const findPeople = createServerFn({ method: "GET" })
	.validator(channelTarget.extend({ term: z.string().max(128) }))
	.handler(async ({ data }) =>
		channelPeople(await openWorkspace(data.organizationId), data.channelId, {
			term: data.term,
		}),
	);

export const publish = createServerFn({ method: "POST" })
	.validator(newPost)
	.handler(({ data }) => savePost(data, []));

export const publishWithFiles = createServerFn({ method: "POST" })
	.validator(z.instanceof(FormData))
	.handler(({ data }) => {
		const message = draft.parse(JSON.parse(String(data.get("message"))));
		const files = z
			.array(z.instanceof(File))
			.min(1)
			.max(maxFiles)
			.parse(data.getAll("file"));
		return savePost(message, files);
	});

async function savePost(data: z.infer<typeof draft>, files: File[]) {
	const scope = await openWorkspace(data.organizationId);
	const { workspace } = scope;
	const { target, body } = data;
	const requested = data.mentions ?? [];
	let mentions: typeof requested = [];
	if (files.length || requested.length) {
		const destination = await findDestination(scope, target);
		if (!destination)
			throw appError("CHANNEL_NOT_FOUND", 404, "Destination unavailable.");
		if (requested.length) {
			const people = await channelPeople(
				scope,
				channelId.parse(destination.id),
				{
					mentions: requested,
				},
			);
			mentions = people.filter((person) => includesMention(body, person));
			if (mentions.length !== requested.length)
				throw appError(
					"WORKSPACE_FORBIDDEN",
					403,
					"A tagged person is unavailable.",
				);
		}
	}
	const attachments = files.length ? await storeFiles(workspace.id, files) : [];
	let created: Awaited<ReturnType<typeof insertPost>>;
	try {
		created = await insertPost(scope, {
			kind: "message",
			target,
			body,
			attachments,
			mentions,
		});
		if (!created) {
			if (target.kind === "channel")
				throw appError("CHANNEL_NOT_FOUND", 404, "Channel not found.");
			throw appError("POST_NOT_FOUND", 404, "Post not found.");
		}
	} catch (error) {
		await removeFiles(workspace.id, attachments);
		throw error;
	}
	await notify(workspace, {
		type: "feed.changed",
		channelId: channelId.parse(created.channelId),
	});
	return postId.parse(created.id);
}

export const deletePost = createServerFn({ method: "POST" })
	.validator(z.object({ organizationId: workspaceId, postId }))
	.handler(async ({ data }) => {
		const { db, user, workspace } = await openWorkspace(data.organizationId);
		const owned = and(
			eq(post.id, data.postId),
			eq(post.authorId, user.id),
			visiblePost(workspace),
		);
		// A cleared author marks deletion. File-only posts have an empty body.
		// Keep only the links needed by surviving replies. Deleting a parent
		// directly would cascade to other people's comments.
		const [[original], , , [removed]] = await db.batch([
			db.select({ attachments: post.attachments }).from(post).where(owned),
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
				.set({
					body: "",
					authorId: "",
					authorName: "",
					attachments: [],
					mentions: [],
				})
				.where(owned)
				.returning({ channelId: post.channelId }),
			// Prune the leaf and walk up through deleted, now childless parents.
			db.delete(post).where(sql`id in (
				with recursive empty_branch(id, parent_id) as (
					select id, parent_id from post
					where id = ${data.postId} and author_id = ''
						and ${visiblePost(workspace)}
						and not exists (select 1 from post where parent_id = ${data.postId})
					union all
					select p.id, p.parent_id from post p
					join empty_branch child on child.parent_id = p.id
					where p.author_id = '' and not exists (
						select 1 from post where parent_id = p.id and id <> child.id
					)
				)
				select id from empty_branch
			)`),
		]);
		if (!original || !removed)
			throw appError("POST_NOT_FOUND", 404, "Post unavailable.");
		await removeFiles(workspace.id, original.attachments);
		await notify(workspace, {
			type: "feed.changed",
			channelId: channelId.parse(removed.channelId),
		});
	});

export const setReaction = createServerFn({ method: "POST" })
	.validator(reactionChange)
	.handler(async ({ data }) => {
		const { db, user, workspace } = await openWorkspace(data.organizationId);
		const { postId, emoji, active } = data;
		const accessible = sql`select id from ${post}
			where id = ${postId} and author_id <> '' and ${visiblePost(workspace)}`;
		const change = active
			? sql`
			insert into ${reaction} (post_id, user_id, emoji)
			select id, ${user.id}, ${emoji} from ${post}
			where id = ${postId} and author_id <> '' and ${visiblePost(workspace)}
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
				channelId: channelId.parse(changed.channel_id),
			});
		else if (active) throw appError("POST_NOT_FOUND", 404, "Post not found.");
	});

const firstPage: PostId | null = null;
export function feedOptions(
	scope: Omit<z.infer<typeof feedPage>, "before"> & { userId: string },
) {
	const { organizationId, channelId, userId, postId } = scope;
	return infiniteQueryOptions({
		queryKey: [
			...workspaceKeys(userId, organizationId).feed,
			channelId,
			postId,
		],
		initialPageParam: firstPage,
		queryFn: ({ pageParam }) =>
			getFeed({
				data: { organizationId, channelId, postId, before: pageParam },
			}),
		getNextPageParam: (last) => last.before,
	});
}
