import type { Attachment } from "@townsqr/contract/attachments";
import type { ContractInputs } from "@townsqr/contract/contract";
import { shortcode } from "@townsqr/contract/emoji";
import { channelId, type PostId } from "@townsqr/contract/model";
import type { NodeId } from "@townsqr/contract/ontology";
import {
	includesMention,
	type Mention,
	maxReactionKinds,
	type PostTarget,
} from "@townsqr/contract/posts";
import { plainText } from "@townsqr/contract/rich-text";
import {
	and,
	asc,
	count,
	desc,
	eq,
	inArray,
	isNull,
	lt,
	ne,
	or,
	sql,
} from "drizzle-orm";
import { appError } from "#/core/errors.ts";
import {
	node,
	notification,
	organizationChannel,
	post,
	reaction,
} from "#/db/schema/workspace.ts";
import type { WorkspaceScope } from "#/engine/scope.ts";
import { runAll } from "#/engine/storage.ts";
import { avatarFor } from "#/modules/account/avatar-url.ts";
import { customEmojiExists } from "#/modules/emoji/operations.ts";
import { authorProfiles, channelPeople } from "#/modules/members/people.ts";
import {
	notify,
	postRecipients,
	previewOf,
	withdraw,
} from "#/modules/notifications/notify.ts";
import { purgeVectors } from "#/modules/ontology/ingest.ts";
import {
	mentionedUsers,
	rewriteNodeStatements,
} from "#/modules/ontology/materialize.ts";
import { removeFiles } from "#/modules/posts/attachments.ts";
import { collectPosts, townStatusFor } from "#/modules/posts/feed.ts";
import {
	createdPost,
	findDestination,
	insertPost,
} from "#/modules/posts/write.ts";
import { townSummaries } from "#/modules/realtime/town-session.ts";
import {
	canManageWorkspace,
	visiblePost,
} from "#/modules/workspaces/permissions.ts";

type Inputs = ContractInputs["posts"];

const pageSize = 20;
const maxReactors = 50;

async function feed(scope: WorkspaceScope, data: Inputs["feed"]) {
	const { db, user, workspace } = scope;
	const allowed = visiblePost(workspace);
	const manager = canManageWorkspace(workspace.memberRole);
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
			authorName: post.authorName,
			createdAt: post.createdAt,
			editedAt: post.editedAt,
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
	const profiles = await authorProfiles(scope, rows);
	const counts = rows.some((row) => row.town) ? scope.towns() : null;
	const summaries = townSummaries(
		db,
		rows.filter((row) => row.town),
	);
	const messages = rows.map(({ authorId, town, editedAt, ...message }) => {
		const profile = profiles.get(authorId);
		const isAuthor = authorId === user.id;
		return {
			...message,
			isAuthor,
			canDelete: isAuthor || (manager && authorId !== ""),
			editedAt: editedAt ?? undefined,
			town: town
				? townStatusFor(counts, message.id, summaries.get(message.id))
				: undefined,
			authorName: profile?.name ?? message.authorName,
			authorImage: profile?.image,
			authorMemberId: profile?.memberId,
			authorAgent: profile?.agent,
		};
	});
	return { posts: collectPosts(messages), before: before ?? null };
}

function mentionCandidates(
	scope: WorkspaceScope,
	data: Inputs["mentionCandidates"],
) {
	return channelPeople(scope, data.channelId, { term: data.term });
}

// Checked before the Worker stores files. The insert repeats the check.
async function destination(scope: WorkspaceScope, target: PostTarget) {
	const found = await findDestination(scope, target);
	if (!found)
		throw appError("CHANNEL_NOT_FOUND", 404, "Destination unavailable.");
	return found.id;
}

type NewPost = {
	target: PostTarget;
	body: string;
	mentions: Mention[];
	attachments: Attachment[];
};

const summaryOf = (body: string, attachments: readonly Attachment[]) =>
	plainText(body) || attachments.map((file) => file.name).join(", ");

async function create(scope: WorkspaceScope, data: NewPost) {
	const { workspace } = scope;
	const { target, body, attachments } = data;
	const channelId = await destination(scope, target);
	let mentions: Mention[] = [];
	if (data.mentions.length) {
		const people = await channelPeople(scope, channelId, {
			mentions: data.mentions,
		});
		mentions = people.filter((person) => includesMention(body, person));
		if (mentions.length !== data.mentions.length)
			throw appError(
				"WORKSPACE_FORBIDDEN",
				403,
				"A tagged person is unavailable.",
			);
	}
	const recipients = await postRecipients(scope, {
		channelId,
		parentId: target.kind === "reply" ? target.parentId : null,
		mentions,
	});
	const users = await mentionedUsers(scope.core, workspace.id, [{ mentions }]);
	const created = insertPost(
		scope,
		{ kind: "message", target, body, attachments, mentions },
		users,
	);
	if (!created) {
		if (target.kind === "channel")
			throw appError("CHANNEL_NOT_FOUND", 404, "Channel not found.");
		throw appError("POST_NOT_FOUND", 404, "Post not found.");
	}
	scope.record({
		kind: "post.created",
		post: createdPost(scope.db, created.id, {
			memberId: workspace.memberId,
			...avatarFor(workspace.memberId, scope.user.image),
		}),
	});
	notify(scope, recipients, {
		channelId: created.channelId,
		postId: created.id,
		rootId: created.rootId,
		messageId: null,
		body: summaryOf(body, attachments),
	});
	await scope.index([
		created.id,
		...attachments.map((file) => file.id),
	] as NodeId[]);
	return created.id;
}

async function edit(scope: WorkspaceScope, data: Inputs["edit"]) {
	const { db, user, workspace } = scope;
	const { postId, body } = data;
	const editable = () =>
		db
			.select({
				channelId: post.channelId,
				rootId: post.rootId,
				body: post.body,
				mentions: post.mentions,
				attachments: post.attachments,
			})
			.from(post)
			.where(
				and(
					eq(post.id, postId),
					eq(post.authorId, user.id),
					eq(post.town, false),
					visiblePost(workspace),
				),
			)
			.get();
	const original = editable();
	if (!original) throw appError("POST_NOT_FOUND", 404, "Post unavailable.");
	if (!body && !original.attachments.length)
		throw appError("BAD_REQUEST", 400, "Write a message.");
	const before = new Set(original.mentions.map((person) => person.memberId));
	const added = (data.mentions ?? []).filter(
		(person) => !before.has(person.memberId) && includesMention(body, person),
	);
	if (body === original.body && !added.length) return;
	const people = added.length
		? await channelPeople(scope, original.channelId, { mentions: added })
		: [];
	if (people.length !== added.length)
		throw appError(
			"WORKSPACE_FORBIDDEN",
			403,
			"A tagged person is unavailable.",
		);
	const mentions = [
		...original.mentions.filter((person) => includesMention(body, person)),
		...people,
	];
	const recipients = added.length
		? await postRecipients(scope, {
				channelId: original.channelId,
				parentId: original.rootId,
				mentions: people,
			})
		: [];
	const users = await mentionedUsers(scope.core, workspace.id, [{ mentions }]);
	// The lookups above can yield to a delete, so check again before writing.
	if (!editable()) throw appError("POST_NOT_FOUND", 404, "Post unavailable.");
	const editedAt = new Date();
	const summary = summaryOf(body, original.attachments);
	runAll(db, [
		db
			.update(post)
			.set({ body, mentions, editedAt })
			.where(eq(post.id, postId)),
		db
			.update(notification)
			.set({ preview: previewOf(summary) })
			.where(eq(notification.postId, postId)),
		...rewriteNodeStatements(
			{ id: postId, authorId: user.id, body, mentions },
			users,
		),
	]);
	scope.record({
		kind: "post.edited",
		postId,
		channelId: original.channelId,
		body,
		mentions,
		editedAt: editedAt.getTime(),
	});
	const notified = new Set(
		db
			.select({ memberId: notification.memberId })
			.from(notification)
			.where(eq(notification.postId, postId))
			.all()
			.map((row) => row.memberId),
	);
	notify(
		scope,
		recipients.filter(
			({ kind, memberId }) => kind === "mention" && !notified.has(memberId),
		),
		{
			channelId: original.channelId,
			postId,
			rootId: original.rootId,
			messageId: null,
			body: summary,
		},
	);
	await scope.index([postId as string as NodeId]);
}

async function remove(scope: WorkspaceScope, data: Inputs["remove"]) {
	const { db, user, workspace } = scope;
	const { postId } = data;
	const target = db
		.select({ channelId: post.channelId, rootId: post.rootId })
		.from(post)
		.where(
			and(
				eq(post.id, postId),
				canManageWorkspace(workspace.memberRole)
					? ne(post.authorId, "")
					: eq(post.authorId, user.id),
				visiblePost(workspace),
			),
		)
		.get();
	if (!target) throw appError("POST_NOT_FOUND", 404, "Post unavailable.");
	if (scope.inTown(postId).length)
		throw appError(
			"MESSAGE_CONFLICT",
			409,
			"Everyone must leave this Town before it can be deleted.",
		);
	const { files, removed, withdrawn } = db.transaction(() =>
		target.rootId === null
			? removeThread(db, postId)
			: removeComment(db, postId),
	);
	scope.record({
		kind: "post.deleted",
		postId,
		channelId: target.channelId,
		removed,
	});
	await withdraw(scope, withdrawn);
	await removeFiles(workspace.id, files);
	await purgeVectors(scope.env, db).catch((error) =>
		console.warn("Vector cleanup failed", error),
	);
}

// Reactions, notifications and knowledge nodes cascade from their posts.
function removeThread(db: WorkspaceScope["db"], id: PostId) {
	const thread = or(eq(post.id, id), eq(post.rootId, id));
	const posts = db
		.select({ id: post.id, attachments: post.attachments })
		.from(post)
		.where(thread)
		.all();
	const withdrawn = db
		.delete(notification)
		.where(
			inArray(
				notification.postId,
				db.select({ id: post.id }).from(post).where(thread),
			),
		)
		.returning({ id: notification.id, memberId: notification.memberId })
		.all();
	db.delete(post).where(eq(post.id, id)).run();
	return {
		files: posts.flatMap((item) => item.attachments),
		removed: posts.map((item) => item.id),
		withdrawn,
	};
}

// A cleared author marks deletion. File-only posts have an empty body.
// Keep only the links needed by surviving replies. Deleting a parent
// directly would cascade to other people's comments.
function removeComment(db: WorkspaceScope["db"], id: PostId) {
	const files =
		db
			.select({ attachments: post.attachments })
			.from(post)
			.where(eq(post.id, id))
			.get()?.attachments ?? [];
	const withdrawn = db
		.delete(notification)
		.where(eq(notification.postId, id))
		.returning({ id: notification.id, memberId: notification.memberId })
		.all();
	db.delete(node).where(eq(node.postId, id)).run();
	db.delete(reaction).where(eq(reaction.postId, id)).run();
	db.update(post)
		.set({
			body: "",
			authorId: "",
			authorName: "",
			attachments: [],
			mentions: [],
			editedAt: null,
		})
		.where(eq(post.id, id))
		.run();
	// Prune the leaf and walk up through deleted, now childless parents.
	const pruned = db
		.delete(post)
		.where(sql`id in (
			with recursive empty_branch(id, parent_id) as (
				select id, parent_id from post
				where id = ${id} and not exists (select 1 from post where parent_id = ${id})
				union all
				select p.id, p.parent_id from post p
				join empty_branch child on child.parent_id = p.id
				where p.author_id = '' and not exists (
					select 1 from post where parent_id = p.id and id <> child.id
				)
			)
			select id from empty_branch
		)`)
		.returning({ id: post.id })
		.all();
	return { files, removed: pruned.map((row) => row.id), withdrawn };
}

function react(scope: WorkspaceScope, data: Inputs["react"]) {
	const { db, user, workspace } = scope;
	const { postId, emoji, active } = data;
	const target = db
		.select({ channelId: post.channelId })
		.from(post)
		.where(
			and(eq(post.id, postId), ne(post.authorId, ""), visiblePost(workspace)),
		)
		.get();
	if (!target) {
		if (active) throw appError("POST_NOT_FOUND", 404, "Post not found.");
		return;
	}
	if (active) {
		const name = shortcode(emoji);
		if (name !== null && !customEmojiExists(db, name))
			throw appError("EMOJI_NOT_FOUND", 404, "Emoji not found.");
		const kinds = db
			.selectDistinct({ emoji: reaction.emoji })
			.from(reaction)
			.where(eq(reaction.postId, postId))
			.all();
		if (
			kinds.length >= maxReactionKinds &&
			!kinds.some((kind) => kind.emoji === emoji)
		)
			throw appError(
				"BAD_REQUEST",
				400,
				`A post can have up to ${maxReactionKinds} different reactions.`,
			);
	}
	const row = { postId, userId: user.id, emoji };
	const changed = active
		? db.insert(reaction).values(row).onConflictDoNothing().returning().get()
		: db
				.delete(reaction)
				.where(
					and(
						eq(reaction.postId, postId),
						eq(reaction.userId, user.id),
						eq(reaction.emoji, emoji),
					),
				)
				.returning()
				.get();
	if (!changed) return;
	const total = db
		.select({ count: count() })
		.from(reaction)
		.where(and(eq(reaction.postId, postId), eq(reaction.emoji, emoji)))
		.get();
	scope.record({
		kind: "reaction.changed",
		postId,
		channelId: target.channelId,
		emoji,
		count: total?.count ?? 0,
		memberId: workspace.memberId,
		active,
	});
}

async function reactors(scope: WorkspaceScope, data: Inputs["reactors"]) {
	const { db, user, workspace } = scope;
	const rows = await db
		.select({ authorId: reaction.userId })
		.from(reaction)
		.innerJoin(post, eq(post.id, reaction.postId))
		.where(
			and(
				eq(reaction.postId, data.postId),
				eq(reaction.emoji, data.emoji),
				visiblePost(workspace),
			),
		)
		.orderBy(desc(eq(reaction.userId, user.id)), sql`${reaction}.rowid`)
		.limit(maxReactors);
	const profiles = await authorProfiles(scope, rows);
	return rows.flatMap((row) => profiles.get(row.authorId) ?? []);
}

async function files(scope: WorkspaceScope, data: Inputs["files"]) {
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
		.innerJoin(organizationChannel, eq(post.channelId, organizationChannel.id))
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
}

function attachment(
	{ db, workspace }: WorkspaceScope,
	data: { postId: PostId; fileId: string },
) {
	const message = db
		.select({ files: post.attachments })
		.from(post)
		.where(and(eq(post.id, data.postId), visiblePost(workspace)))
		.get();
	return message?.files.find((item) => item.id === data.fileId) ?? null;
}

export const postOperations = {
	feed,
	mentionCandidates,
	destination,
	create,
	edit,
	remove,
	react,
	reactors,
	files,
	attachment,
};
