import { and, eq, gt, sql } from "drizzle-orm";
import type { AppEnv } from "#/core/env.ts";
import { getCoreDb, getWorkspaceDb } from "#/db/client.ts";
import { organization, organizationMember, session } from "#/db/schema/core.ts";
import { channelMember, organizationChannel } from "#/db/schema/workspace.ts";
import type { Viewer } from "#/modules/realtime/protocol.ts";
import { canManageWorkspace } from "#/modules/workspaces/permissions.ts";

// One workspace per Durable Object. A full Town needs the same three D1 reads
// as a single join, even when many participants need their access rechecked.
export async function townAccessBatch(env: AppEnv, viewers: Viewer[]) {
	const first = viewers[0];
	if (!first) return [];
	const sessions = JSON.stringify(viewers.map((v) => v.sessionId));
	const members = await getCoreDb(env)
		.select({
			id: organization.id,
			databaseBinding: organization.databaseBinding,
			memberId: organizationMember.id,
			userId: organizationMember.userId,
			memberRole: organizationMember.role,
			sessionId: session.id,
		})
		.from(organizationMember)
		.innerJoin(
			organization,
			eq(organization.id, organizationMember.organizationId),
		)
		.innerJoin(session, eq(session.userId, organizationMember.userId))
		.where(
			and(
				eq(organization.id, first.organizationId),
				eq(organization.state, "active"),
				sql`${session.id} in (select value from json_each(${sessions}))`,
				gt(session.expiresAt, new Date()),
			),
		);
	if (!members[0]) return [];
	const bySession = new Map(members.map((m) => [m.sessionId, m]));
	const db = await getWorkspaceDb(env, members[0]);
	const channels = JSON.stringify(viewers.map((v) => v.channelId));
	const ids = JSON.stringify(members.map((m) => m.memberId));
	const grants = await db
		.select({
			id: organizationChannel.id,
			restricted: organizationChannel.restricted,
			member: channelMember.memberId,
		})
		.from(organizationChannel)
		.leftJoin(
			channelMember,
			and(
				eq(organizationChannel.id, channelMember.channelId),
				sql`${channelMember.memberId} in (select value from json_each(${ids}))`,
			),
		)
		.where(
			sql`${organizationChannel.id} in (select value from json_each(${channels}))`,
		);
	return viewers.map((viewer) => {
		const membership = bySession.get(viewer.sessionId);
		if (
			!membership ||
			membership.id !== viewer.organizationId ||
			membership.memberId !== viewer.memberId
		)
			return null;
		const allowed = grants.some(
			(g) =>
				g.id === viewer.channelId &&
				(!g.restricted ||
					canManageWorkspace(membership.memberRole) ||
					g.member === membership.memberId),
		);
		return allowed ? { db, membership } : null;
	});
}

export async function townAccess(env: AppEnv, viewer: Viewer) {
	return (await townAccessBatch(env, [viewer]))[0] ?? null;
}
