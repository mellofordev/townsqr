import type { ContractInputs } from "@townsqr/contract/contract";
import { and, eq, gt, isNull, sql } from "drizzle-orm";
import { appError } from "#/core/errors.ts";
import { organizationMember, user } from "#/db/schema/core.ts";
import {
	notification,
	notificationPreference,
	post,
} from "#/db/schema/workspace.ts";
import { channelAccess } from "#/engine/changes.ts";
import type { WorkspaceScope } from "#/engine/scope.ts";
import { notify } from "#/modules/notifications/notify.ts";
import {
	canManageWorkspace,
	visiblePost,
} from "#/modules/workspaces/permissions.ts";

type Inputs = ContractInputs["town"];

const ringCooldown = 30_000;

// Only someone in the Town can ring. Agents and members already in it, who
// muted the channel, who can't read it or who were rung moments ago are skipped.
async function ring(scope: WorkspaceScope, data: Inputs["ring"]) {
	const { db, core, workspace } = scope;
	const town = db
		.select({ channelId: post.channelId })
		.from(post)
		.where(
			and(
				eq(post.id, data.postId),
				eq(post.town, true),
				visiblePost(workspace),
			),
		)
		.get();
	if (!town) throw appError("POST_NOT_FOUND", 404, "Town not found.");
	const present = new Set(scope.inTown(data.postId));
	if (!present.has(workspace.memberId))
		throw appError("BAD_REQUEST", 400, "Join the Town to ring people.");
	const members = await core
		.select({
			memberId: organizationMember.id,
			memberRole: organizationMember.role,
		})
		.from(organizationMember)
		.innerJoin(user, eq(user.id, organizationMember.userId))
		.where(
			and(
				eq(organizationMember.organizationId, workspace.id),
				isNull(user.agentKind),
				data.memberIds
					? sql`${organizationMember.id} in (select value from json_each(${JSON.stringify(data.memberIds)}))`
					: undefined,
			),
		);
	const muted = new Set(
		db
			.select({ memberId: notificationPreference.memberId })
			.from(notificationPreference)
			.where(
				and(
					eq(notificationPreference.channelId, town.channelId),
					eq(notificationPreference.level, "none"),
				),
			)
			.all()
			.map((row) => row.memberId),
	);
	const recent = new Set(
		db
			.select({ memberId: notification.memberId })
			.from(notification)
			.where(
				and(
					eq(notification.postId, data.postId),
					eq(notification.kind, "ring"),
					gt(notification.createdAt, Date.now() - ringCooldown),
				),
			)
			.all()
			.map((row) => row.memberId),
	);
	const canRead = channelAccess(db);
	const recipients = members.flatMap((member) =>
		present.has(member.memberId) ||
		muted.has(member.memberId) ||
		recent.has(member.memberId) ||
		!canRead(
			{
				memberId: member.memberId,
				manager: canManageWorkspace(member.memberRole),
			},
			town.channelId,
		)
			? []
			: [{ ...member, kind: "ring" as const }],
	);
	notify(scope, recipients, {
		channelId: town.channelId,
		postId: data.postId,
		rootId: null,
		messageId: null,
		body: "",
	});
	return { rung: recipients.length };
}

export const townOperations = { ring };
