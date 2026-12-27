import type { ChannelId, MessageId, PostId } from "@townsqr/contract/model";
import type {
	NotificationId,
	NotificationKind,
	NotificationLevel,
} from "@townsqr/contract/notifications";
import type { Mention } from "@townsqr/contract/posts";
import { and, count, eq, isNull, ne, or, sql } from "drizzle-orm";
import { newNotificationId } from "#/core/ids.ts";
import type { CoreDatabase } from "#/db/client.ts";
import { organizationMember } from "#/db/schema/core.ts";
import {
	notification,
	notificationPreference,
	organizationChannel,
	post,
} from "#/db/schema/workspace.ts";
import { channelAccess } from "#/engine/changes.ts";
import type { WorkspaceScope } from "#/engine/scope.ts";
import type { WorkspaceDb } from "#/engine/storage.ts";
import { avatarFor } from "#/modules/account/avatar-url.ts";
import {
	canManageWorkspace,
	type Membership,
	visibleChannel,
} from "#/modules/workspaces/permissions.ts";

export type Recipient = Membership & { kind: NotificationKind };

type Content = {
	channelId: ChannelId | null;
	postId: PostId | null;
	rootId: PostId | null;
	messageId: MessageId | null;
	body: string;
};

const json = (values: readonly string[]) => JSON.stringify(values);

export function visibleNotification(member: Membership) {
	const allowed = visibleChannel(member);
	if (!allowed) return undefined;
	return or(
		isNull(notification.channelId),
		sql`${notification.channelId} in (select id from ${organizationChannel} where ${allowed})`,
	);
}

export function unreadCount(db: WorkspaceDb, member: Membership) {
	return (
		db
			.select({ count: count() })
			.from(notification)
			.where(
				and(
					eq(notification.memberId, member.memberId),
					isNull(notification.readAt),
					visibleNotification(member),
				),
			)
			.get()?.count ?? 0
	);
}

export async function membersOf(
	core: CoreDatabase,
	organizationId: string,
	ids: { memberIds?: readonly string[]; userIds?: readonly string[] },
) {
	const memberIds = ids.memberIds ?? [];
	const userIds = ids.userIds ?? [];
	if (!memberIds.length && !userIds.length) return [];
	return core
		.select({
			memberId: organizationMember.id,
			userId: organizationMember.userId,
			memberRole: organizationMember.role,
		})
		.from(organizationMember)
		.where(
			and(
				eq(organizationMember.organizationId, organizationId),
				or(
					sql`${organizationMember.id} in (select value from json_each(${json(memberIds)}))`,
					sql`${organizationMember.userId} in (select value from json_each(${json(userIds)}))`,
				),
			),
		);
}

function threadAuthors(db: WorkspaceDb, parentId: PostId) {
	const parent = db
		.select({ root: sql<PostId>`coalesce(${post.rootId}, ${post.id})` })
		.from(post)
		.where(eq(post.id, parentId))
		.get();
	if (!parent) return [];
	return db
		.selectDistinct({ userId: post.authorId })
		.from(post)
		.where(
			and(
				or(eq(post.id, parent.root), eq(post.rootId, parent.root)),
				ne(post.authorId, ""),
			),
		)
		.all()
		.map((row) => row.userId);
}

// A mention outranks a reply, and a reply outranks a new-post alert. Members
// who muted the channel or can no longer read it get nothing.
export async function postRecipients(
	scope: WorkspaceScope,
	target: {
		channelId: ChannelId;
		parentId: PostId | null;
		mentions: Mention[];
	},
): Promise<Recipient[]> {
	const { db, core, workspace } = scope;
	const authors = target.parentId ? threadAuthors(db, target.parentId) : [];
	const subscribers = target.parentId
		? []
		: db
				.select({ memberId: notificationPreference.memberId })
				.from(notificationPreference)
				.where(
					and(
						eq(notificationPreference.channelId, target.channelId),
						eq(notificationPreference.level, "all"),
					),
				)
				.all()
				.map((row) => row.memberId);
	const mentioned = target.mentions.map((person) => person.memberId);
	const members = await membersOf(core, workspace.id, {
		memberIds: [...mentioned, ...subscribers],
		userIds: authors,
	});
	const byMember = new Map(members.map((row) => [row.memberId, row]));
	const byUser = new Map(members.map((row) => [row.userId, row]));
	const kinds = new Map<string, NotificationKind>();
	const add = (memberId: string | undefined, kind: NotificationKind) => {
		if (memberId && !kinds.has(memberId)) kinds.set(memberId, kind);
	};
	for (const id of mentioned) add(byMember.get(id)?.memberId, "mention");
	for (const id of authors) add(byUser.get(id)?.memberId, "reply");
	for (const id of subscribers) add(byMember.get(id)?.memberId, "post");
	kinds.delete(workspace.memberId);
	if (!kinds.size) return [];
	const levels = new Map(
		db
			.select({
				memberId: notificationPreference.memberId,
				level: notificationPreference.level,
			})
			.from(notificationPreference)
			.where(
				and(
					eq(notificationPreference.channelId, target.channelId),
					sql`${notificationPreference.memberId} in (select value from json_each(${json([...kinds.keys()])}))`,
				),
			)
			.all()
			.map((row): [string, NotificationLevel] => [row.memberId, row.level]),
	);
	const canRead = channelAccess(db);
	return [...kinds].flatMap(([memberId, kind]) => {
		const member = byMember.get(memberId);
		if (!member || levels.get(memberId) === "none") return [];
		const manager = canManageWorkspace(member.memberRole);
		if (!canRead({ memberId, manager }, target.channelId)) return [];
		return [{ memberId, memberRole: member.memberRole, kind }];
	});
}

const rowsPerInsert = 7;

export function previewOf(body: string) {
	return Array.from(body).slice(0, 160).join("");
}

// Call in the same synchronous turn as the write that caused it, so the
// notifications commit with it and follow its change in the log.
export function notify(
	scope: WorkspaceScope,
	recipients: readonly Recipient[],
	content: Content,
) {
	if (!recipients.length) return;
	const { db, workspace, user } = scope;
	const { body, ...target } = content;
	const createdAt = Date.now();
	const preview = previewOf(body);
	const rows = recipients.map((recipient) => ({
		id: newNotificationId(),
		memberId: recipient.memberId,
		kind: recipient.kind,
		actorMemberId: workspace.memberId,
		actorName: user.name,
		...target,
		preview,
		createdAt,
	}));
	for (let i = 0; i < rows.length; i += rowsPerInsert)
		db.insert(notification)
			.values(rows.slice(i, i + rowsPerInsert))
			.run();
	const actor = {
		memberId: workspace.memberId,
		name: user.name,
		...avatarFor(workspace.memberId, user.image),
	};
	rows.forEach((row, i) => {
		const recipient = recipients[i];
		if (!recipient) return;
		scope.record({
			kind: "notification.created",
			memberId: row.memberId,
			notification: {
				id: row.id,
				kind: row.kind,
				actor,
				channelId: row.channelId,
				postId: row.postId,
				rootId: row.rootId,
				preview,
				createdAt,
				read: false,
			},
			unread: unreadCount(db, recipient),
		});
	});
}

// For notifications deleted with the content they pointed at.
export async function withdraw(
	scope: WorkspaceScope,
	removed: readonly { id: NotificationId; memberId: string }[],
) {
	if (!removed.length) return;
	const members = await membersOf(scope.core, scope.workspace.id, {
		memberIds: [...new Set(removed.map((row) => row.memberId))],
	});
	for (const member of members)
		scope.record({
			kind: "notifications.changed",
			memberId: member.memberId,
			read: [],
			removed: removed
				.filter((row) => row.memberId === member.memberId)
				.map((row) => row.id),
			unread: unreadCount(scope.db, member),
		});
}
