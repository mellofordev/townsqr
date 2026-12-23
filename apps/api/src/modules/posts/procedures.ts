import { channelId } from "@townsqr/contract/model";
import type { NodeId } from "@townsqr/contract/ontology";
import { includesMention, type newPost } from "@townsqr/contract/posts";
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
import type { z } from "zod";
import type { RequestContext } from "#/core/context.ts";
import { getEnv } from "#/core/env.ts";
import { appError } from "#/core/errors.ts";
import { os } from "#/core/procedure.ts";
import {
	node,
	organizationChannel,
	post,
	reaction,
} from "#/db/schema/workspace.ts";
import { authorProfiles, channelPeople } from "#/modules/members/people.ts";
import { purgeVectors } from "#/modules/ontology/ingest.ts";
import { mentionedUsers } from "#/modules/ontology/materialize.ts";
import { enqueue } from "#/modules/ontology/queue.ts";
import { removeFiles, storeFiles } from "#/modules/posts/attachments.ts";
import { collectPosts, townStatusFor } from "#/modules/posts/feed.ts";
import { findDestination, insertPost } from "#/modules/posts/write.ts";
import { notify, townCounts } from "#/modules/realtime/room-client.ts";
import { openWorkspace } from "#/modules/workspaces/membership.ts";
import { visiblePost } from "#/modules/workspaces/permissions.ts";

const pageSize = 20;

const feed = os.posts.feed.handler(
	async ({ input: data, context: { ctx } }) => {
		const scope = await openWorkspace(ctx, data.organizationId);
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
		const ids = roots.slice(0, pageSize).map((root) => root.id);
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
	},
);

const mentionCandidates = os.posts.mentionCandidates.handler(
	async ({ input: data, context: { ctx } }) =>
		channelPeople(
			await openWorkspace(ctx, data.organizationId),
			data.channelId,
			{
				term: data.term,
			},
		),
);

async function savePost(ctx: RequestContext, data: z.infer<typeof newPost>) {
	const files = data.files ?? [];
	const scope = await openWorkspace(ctx, data.organizationId);
	const { workspace } = scope;
	const { target, body } = data;
	const requested = data.mentions ?? [];
	let mentions: typeof requested = [];
	if (files.length || requested.length) {
		const destination = await findDestination(scope, target);
		if (!destination)
			throw appError("CHANNEL_NOT_FOUND", 404, "Destination unavailable.");
		if (requested.length) {
			const people = await channelPeople(scope, destination.id, {
				mentions: requested,
			});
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
	const users = await mentionedUsers(scope.core, workspace.id, [{ mentions }]);
	let created: Awaited<ReturnType<typeof insertPost>>;
	try {
		created = await insertPost(
			scope,
			{ kind: "message", target, body, attachments, mentions },
			users,
		);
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
		channelId: created.channelId,
	});
	await enqueue(
		getEnv(),
		{ organizationId: workspace.id, binding: workspace.databaseBinding },
		[created.id, ...attachments.map((file) => file.id)] as NodeId[],
	);
	return created.id;
}

const remove = os.posts.remove.handler(
	async ({ input: data, context: { ctx } }) => {
		const { db, user, workspace } = await openWorkspace(
			ctx,
			data.organizationId,
		);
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
				.delete(node)
				.where(
					inArray(
						node.postId,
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
			channelId: removed.channelId,
		});
		await purgeVectors(getEnv(), db).catch((error) =>
			console.warn("Vector cleanup failed", error),
		);
	},
);

const react = os.posts.react.handler(
	async ({ input: data, context: { ctx } }) => {
		const { db, user, workspace } = await openWorkspace(
			ctx,
			data.organizationId,
		);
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
	},
);

const files = os.posts.files.handler(
	async ({ input: data, context: { ctx } }) => {
		const scope = await openWorkspace(ctx, data.organizationId);
		const { db, workspace } = scope;
		const rows = await db
			.select({
				id: post.id,
				rootId: post.rootId,
				parentId: post.parentId,
				attachments: post.attachments,
				createdAt: post.createdAt,
				authorId: post.authorId,
				authorName: post.authorName,
				inChannel: {
					id: organizationChannel.id,
					name: organizationChannel.name,
					slug: organizationChannel.slug,
				},
			})
			.from(post)
			.innerJoin(
				organizationChannel,
				eq(post.channelId, organizationChannel.id),
			)
			.where(
				and(
					visiblePost(workspace),
					sql`${post.authorId} <> ''`,
					sql`${post.attachments} <> '[]'`,
					data.before ? lt(post.id, data.before) : undefined,
				),
			)
			.orderBy(desc(post.id))
			.limit(pageSize + 1);
		const page = rows.slice(0, pageSize);
		const authors = await authorProfiles(scope, page);
		return {
			sources: page.map(
				({ rootId, parentId, authorId, authorName, inChannel, ...row }) => ({
					...row,
					threadId: rootId ?? row.id,
					replyTo: parentId,
					inChannel: { ...inChannel, id: channelId.parse(inChannel.id) },
					authoredBy: authors.get(authorId) ?? {
						memberId: null,
						name: authorName,
					},
				}),
			),
			before: rows.length > pageSize ? (page.at(-1)?.id ?? null) : null,
		};
	},
);

const create = os.posts.create.handler(({ input, context: { ctx } }) =>
	savePost(ctx, input),
);

export const posts = {
	feed,
	create,
	remove,
	react,
	mentionCandidates,
	files,
};
