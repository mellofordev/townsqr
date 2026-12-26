import type { ContractInputs } from "@townsqr/contract/contract";
import {
	defaultNotificationLevel,
	type ReadTarget,
} from "@townsqr/contract/notifications";
import { and, desc, eq, isNull, lt, or, sql } from "drizzle-orm";
import { appError } from "#/core/errors.ts";
import { organizationMember, user } from "#/db/schema/core.ts";
import {
	notification,
	notificationPreference,
	organizationChannel,
} from "#/db/schema/workspace.ts";
import type { WorkspaceScope } from "#/engine/scope.ts";
import { avatarFor } from "#/modules/account/avatar-url.ts";
import {
	unreadCount,
	visibleNotification,
} from "#/modules/notifications/notify.ts";
import { visibleChannel } from "#/modules/workspaces/permissions.ts";

type Inputs = ContractInputs["notifications"];

const pageSize = 30;

async function actorProfiles(
	{ core, workspace }: WorkspaceScope,
	memberIds: readonly string[],
) {
	if (!memberIds.length)
		return new Map<string, { name: string; image?: string }>();
	const rows = await core
		.select({
			memberId: organizationMember.id,
			name: user.name,
			image: user.image,
		})
		.from(organizationMember)
		.innerJoin(user, eq(organizationMember.userId, user.id))
		.where(
			and(
				eq(organizationMember.organizationId, workspace.id),
				sql`${organizationMember.id} in (select value from json_each(${JSON.stringify(memberIds)}))`,
			),
		);
	return new Map(
		rows.map(({ memberId, name, image }) => [
			memberId,
			{ name, ...avatarFor(memberId, image) },
		]),
	);
}

async function list(scope: WorkspaceScope, data: Inputs["list"]) {
	const { db, workspace } = scope;
	const rows = db
		.select()
		.from(notification)
		.where(
			and(
				eq(notification.memberId, workspace.memberId),
				visibleNotification(workspace),
				data.before ? lt(notification.id, data.before) : undefined,
			),
		)
		.orderBy(desc(notification.id))
		.limit(pageSize + 1)
		.all();
	const page = rows.slice(0, pageSize);
	const actors = await actorProfiles(scope, [
		...new Set(page.map((row) => row.actorMemberId)),
	]);
	return {
		items: page.map((row) => ({
			id: row.id,
			kind: row.kind,
			actor: {
				memberId: row.actorMemberId,
				...(actors.get(row.actorMemberId) ?? { name: row.actorName }),
			},
			channelId: row.channelId,
			postId: row.postId,
			rootId: row.rootId,
			preview: row.preview,
			createdAt: row.createdAt,
			read: row.readAt !== null,
		})),
		before: rows.length > pageSize ? (page.at(-1)?.id ?? null) : null,
		unread: unreadCount(db, workspace),
	};
}

function readFilter(target: ReadTarget) {
	switch (target.kind) {
		case "all":
			return undefined;
		case "ids":
			return sql`${notification.id} in (select value from json_each(${JSON.stringify(target.ids)}))`;
		case "dm":
			return and(
				eq(notification.kind, "dm"),
				eq(notification.actorMemberId, target.peerId),
			);
		case "thread":
			return or(
				eq(notification.rootId, target.rootId),
				eq(notification.postId, target.rootId),
			);
	}
}

function markRead(scope: WorkspaceScope, data: Inputs["markRead"]) {
	const { db, workspace } = scope;
	const read = db
		.update(notification)
		.set({ readAt: Date.now() })
		.where(
			and(
				eq(notification.memberId, workspace.memberId),
				isNull(notification.readAt),
				readFilter(data.target),
			),
		)
		.returning({ id: notification.id })
		.all();
	if (!read.length) return;
	scope.record({
		kind: "notifications.changed",
		memberId: workspace.memberId,
		read: data.target.kind === "all" ? "all" : read.map((row) => row.id),
		removed: [],
		unread: unreadCount(db, workspace),
	});
}

function preferences({ db, workspace }: WorkspaceScope) {
	return db
		.select({
			channelId: notificationPreference.channelId,
			level: notificationPreference.level,
		})
		.from(notificationPreference)
		.where(eq(notificationPreference.memberId, workspace.memberId))
		.all();
}

function setPreference(scope: WorkspaceScope, data: Inputs["setPreference"]) {
	const { db, workspace } = scope;
	const { channelId, level } = data;
	const channel = db
		.select({ id: organizationChannel.id })
		.from(organizationChannel)
		.where(
			and(eq(organizationChannel.id, channelId), visibleChannel(workspace)),
		)
		.get();
	if (!channel) throw appError("CHANNEL_NOT_FOUND", 404, "Channel not found.");
	const key = and(
		eq(notificationPreference.memberId, workspace.memberId),
		eq(notificationPreference.channelId, channelId),
	);
	if (level === defaultNotificationLevel)
		db.delete(notificationPreference).where(key).run();
	else
		db.insert(notificationPreference)
			.values({ memberId: workspace.memberId, channelId, level })
			.onConflictDoUpdate({
				target: [
					notificationPreference.memberId,
					notificationPreference.channelId,
				],
				set: { level },
			})
			.run();
	scope.record({
		kind: "notification.preference",
		memberId: workspace.memberId,
		channelId,
		level,
	});
}

export const notificationOperations = {
	list,
	markRead,
	preferences,
	setPreference,
};
