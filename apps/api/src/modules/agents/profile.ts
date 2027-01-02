import { runnableKinds } from "@townsqr/contract/agent-runs";
import type { AgentKind, AgentProfile } from "@townsqr/contract/agents";
import { and, asc, eq, inArray, isNotNull, type SQL, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/sqlite-core";
import type { CoreDatabase } from "#/db/client.ts";
import { organizationMember, user } from "#/db/schema/core.ts";

export const ownerMember = alias(organizationMember, "owner_member");
export const owner = alias(user, "owner");

export function agentFrom(row: {
	agentKind: AgentKind | null;
	ownerId: string | null;
	ownerName: string | null;
}): AgentProfile | undefined {
	if (!row.agentKind || !row.ownerId || row.ownerName === null) return;
	return {
		kind: row.agentKind,
		owner: { memberId: row.ownerId, name: row.ownerName },
	};
}

// Deleting an owner's membership cascades to their agents. Read where their
// pictures are stored first, so those can be deleted afterwards.
export async function agentPhotos(core: CoreDatabase, owners: SQL | undefined) {
	const rows = await core
		.select({ id: user.id })
		.from(user)
		.innerJoin(organizationMember, eq(organizationMember.id, user.agentOwnerId))
		.where(and(owners, isNotNull(user.image)));
	return rows.map(({ id }) => `avatars/${id}/`);
}

// The agents a desktop app can run for these members.
export async function ownedAgents(
	core: CoreDatabase,
	ownerIds: readonly string[],
) {
	return core
		.select({ agentId: organizationMember.id, ownerId: user.agentOwnerId })
		.from(user)
		.innerJoin(organizationMember, eq(organizationMember.userId, user.id))
		.where(
			and(
				sql`${user.agentOwnerId} in (select value from json_each(${JSON.stringify(ownerIds)}))`,
				inArray(user.agentKind, [...runnableKinds]),
			),
		)
		.orderBy(asc(organizationMember.id));
}
