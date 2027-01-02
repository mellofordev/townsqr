import type { AgentKind, AgentProfile } from "@townsqr/contract/agents";
import { and, eq, isNotNull, type SQL } from "drizzle-orm";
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
