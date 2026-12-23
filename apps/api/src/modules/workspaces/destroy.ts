import type { WorkspaceId } from "@townsqr/contract/model";
import { eq, exists, sql } from "drizzle-orm";
import type { AppEnv } from "#/core/env.ts";
import type { CoreDatabase } from "#/db/client.ts";
import { bindWorkspace } from "#/db/client.ts";
import {
	activeWorkspace,
	organization,
	organizationMember,
} from "#/db/schema/core.ts";
import {
	channelMember,
	directMessage,
	entity,
	link,
	node,
	nodeChunk,
	nodeMention,
	organizationChannel,
	post,
	reaction,
	readState,
	workspaceIdentity,
} from "#/db/schema/workspace.ts";
import { vectorStore } from "#/modules/ontology/models.ts";
import { notify } from "#/modules/realtime/room-client.ts";

type Placement = { id: WorkspaceId; databaseBinding: string };

// Every statement re-checks the identity inside the batch, so a binding that
// was already reclaimed by a new workspace is never touched.
export async function wipeWorkspaceDatabase(
	env: AppEnv,
	databaseBinding: string,
	organizationId: string,
) {
	const db = bindWorkspace(env, databaseBinding);
	const owned = exists(
		db
			.select({ slot: workspaceIdentity.slot })
			.from(workspaceIdentity)
			.where(eq(workspaceIdentity.organizationId, organizationId)),
	);
	const vectors = await db
		.select({ id: nodeChunk.vectorId })
		.from(nodeChunk)
		.where(owned);
	await db.batch([
		db.delete(reaction).where(owned),
		db.delete(link).where(owned),
		db.delete(nodeMention).where(owned),
		db.delete(node).where(owned),
		db.delete(nodeChunk).where(owned),
		db.delete(entity).where(owned),
		db.delete(readState).where(owned),
		db.delete(post).where(owned),
		db.delete(channelMember).where(owned),
		db.delete(organizationChannel).where(owned),
		db.delete(directMessage).where(owned),
		db
			.delete(workspaceIdentity)
			.where(eq(workspaceIdentity.organizationId, organizationId)),
	]);
	try {
		await vectorStore(env)?.remove(vectors.map((row) => row.id));
	} catch (error) {
		console.warn("Vector cleanup failed", organizationId, error);
	}
}

async function deletePrefix(env: AppEnv, prefix: string) {
	const bucket = env.ATTACHMENTS;
	if (!bucket) return;
	let cursor: string | undefined;
	do {
		const page = await bucket.list({ prefix, cursor, limit: 1000 });
		if (page.objects.length)
			await bucket.delete(page.objects.map((object) => object.key));
		cursor = page.truncated ? page.cursor : undefined;
	} while (cursor);
}

export async function deleteStoredFiles(env: AppEnv, prefixes: string[]) {
	try {
		for (const prefix of prefixes) await deletePrefix(env, prefix);
	} catch (error) {
		console.warn("Stored file cleanup failed", prefixes, error);
	}
}

// Removing the core row revokes access for everyone at once and frees the
// binding. If the tenant wipe fails afterwards, provisioning reclaims the
// orphaned database the next time that binding is assigned.
export async function destroyWorkspace(
	core: CoreDatabase,
	env: AppEnv,
	workspace: Placement,
) {
	const members = await core
		.select({ userId: organizationMember.userId })
		.from(organizationMember)
		.where(eq(organizationMember.organizationId, workspace.id));
	const users = JSON.stringify(members.map(({ userId }) => userId));
	await core.batch([
		core.delete(organization).where(eq(organization.id, workspace.id)),
		core
			.insert(activeWorkspace)
			.select(sql`
			select ${organizationMember.userId}, ${organizationMember.organizationId}
			from ${organizationMember}
			join ${organization} on ${organization.id} = ${organizationMember.organizationId}
			where ${organizationMember.userId} in (select value from json_each(${users}))
				and ${organization.state} = 'active'
				and ${organizationMember.createdAt} = (
					select min(earliest.created_at) from ${organizationMember} earliest
					join ${organization} live on live.id = earliest.organization_id
					where earliest.user_id = ${organizationMember.userId} and live.state = 'active'
				)
		`)
			.onConflictDoNothing(),
	]);
	await notify(workspace, { type: "workspace.deleted" });
	try {
		await wipeWorkspaceDatabase(env, workspace.databaseBinding, workspace.id);
	} catch (error) {
		console.warn("Workspace database wipe failed", workspace.id, error);
	}
	await deleteStoredFiles(env, [
		`${workspace.id}/`,
		`workspace-logos/${workspace.id}/`,
	]);
}
