import { eq, sql } from "drizzle-orm";
import type { AppEnv } from "#/core/env.ts";
import type { CoreDatabase } from "#/db/client.ts";
import {
	activeWorkspace,
	organization,
	organizationMember,
} from "#/db/schema/core.ts";
import { workspaceStub } from "#/engine/client.ts";
import { agentPhotos } from "#/modules/agents/profile.ts";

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

// Removing the core row revokes access for everyone at once. The workspace
// object then closes its sockets and erases its own storage.
export async function destroyWorkspace(
	core: CoreDatabase,
	env: AppEnv,
	workspace: { id: string },
) {
	const members = await core
		.select({ userId: organizationMember.userId })
		.from(organizationMember)
		.where(eq(organizationMember.organizationId, workspace.id));
	const photos = await agentPhotos(
		core,
		eq(organizationMember.organizationId, workspace.id),
	);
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
	try {
		await workspaceStub(env, workspace.id).destroy();
	} catch (error) {
		console.warn("Workspace storage cleanup failed", workspace.id, error);
	}
	await deleteStoredFiles(env, [
		`${workspace.id}/`,
		`workspace-logos/${workspace.id}/`,
		...photos,
	]);
}
