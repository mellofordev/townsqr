import { and, eq, gt } from "drizzle-orm";
import { getCoreDb, getWorkspaceDb } from "#/db/index.ts";
import { organizationChannel } from "#/db/schema/workspace.ts";
import { organization, organizationMember, session } from "#/db/schema.ts";
import { visibleChannel } from "#/server/authorization/workspace.ts";
import type { AppEnv } from "#/server/env.ts";
import type { Viewer } from "#/server/realtime.ts";

// A long-lived socket must not become a permanent grant to join a call.
export async function canJoin(env: AppEnv, viewer: Viewer) {
	const membership = await getCoreDb(env)
		.select({
			id: organization.id,
			databaseBinding: organization.databaseBinding,
			memberId: organizationMember.id,
			memberRole: organizationMember.role,
		})
		.from(organizationMember)
		.innerJoin(
			organization,
			eq(organization.id, organizationMember.organizationId),
		)
		.innerJoin(session, eq(session.userId, organizationMember.userId))
		.where(
			and(
				eq(organizationMember.id, viewer.memberId),
				eq(organization.id, viewer.organizationId),
				eq(organization.state, "active"),
				eq(session.id, viewer.sessionId),
				gt(session.expiresAt, new Date()),
			),
		)
		.get();
	if (!membership || !viewer.channelId) return false;
	const db = await getWorkspaceDb(env, membership);
	return !!(await db
		.select({ id: organizationChannel.id })
		.from(organizationChannel)
		.where(
			and(
				eq(organizationChannel.id, viewer.channelId),
				visibleChannel(membership),
			),
		)
		.get());
}
