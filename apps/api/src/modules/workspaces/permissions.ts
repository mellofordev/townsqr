import { eq, inArray, or, sql } from "drizzle-orm";
import { appError } from "#/core/errors.ts";
import {
	channelMember,
	organizationChannel,
	post,
} from "#/db/schema/workspace.ts";
import type { WorkspaceContext } from "#/modules/workspaces/membership.ts";

export function canManageWorkspace(role: string) {
	return role === "owner" || role === "admin";
}

export type Membership = Pick<WorkspaceContext, "memberId" | "memberRole">;

export function visibleChannel(workspace: Membership) {
	if (canManageWorkspace(workspace.memberRole)) return undefined;
	return or(
		eq(organizationChannel.restricted, false),
		inArray(
			organizationChannel.id,
			sql`(select channel_id from ${channelMember} where member_id = ${workspace.memberId})`,
		),
	);
}

export function visiblePost(workspace: Membership) {
	const allowed = visibleChannel(workspace);
	if (!allowed) return sql`1`;
	return inArray(
		post.channelId,
		sql`(select id from ${organizationChannel} where ${allowed})`,
	);
}

export function assertCanManageWorkspace(role: string) {
	if (canManageWorkspace(role)) {
		return;
	}

	throw appError(
		"WORKSPACE_FORBIDDEN",
		403,
		"You need admin access to manage this workspace.",
	);
}
