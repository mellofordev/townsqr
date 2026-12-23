import { type WorkspaceId, workspaceId } from "@townsqr/contract/model";
import { and, eq } from "drizzle-orm";
import { type RequestContext, requireSession } from "#/core/context.ts";
import { appError } from "#/core/errors.ts";
import { type CoreDatabase, getWorkspaceDb } from "#/db/client.ts";
import {
	activeWorkspace,
	organization,
	organizationMember,
} from "#/db/schema/core.ts";

export type WorkspaceTarget = { id: WorkspaceId } | { slug: string };

const workspaceFields = {
	id: organization.id,
	slug: organization.slug,
	databaseBinding: organization.databaseBinding,
	inviteCode: organization.inviteCode,
	sharedInvitesEnabled: organization.sharedInvitesEnabled,
	memberId: organizationMember.id,
	memberRole: organizationMember.role,
	name: organization.name,
	logoId: organization.logoId,
};

// The client names a workspace by ID or slug, never by database binding.
// Membership is checked in the same query.
export async function findMembership(
	core: CoreDatabase,
	userId: string,
	target: WorkspaceTarget,
) {
	const [workspace] = await core
		.select(workspaceFields)
		.from(organizationMember)
		.innerJoin(
			organization,
			eq(organizationMember.organizationId, organization.id),
		)
		.where(
			and(
				eq(organizationMember.userId, userId),
				"id" in target
					? eq(organization.id, target.id)
					: eq(organization.slug, target.slug),
				eq(organization.state, "active"),
			),
		);
	return workspace
		? { ...workspace, id: workspaceId.parse(workspace.id) }
		: null;
}

export async function requireWorkspace(
	ctx: RequestContext,
	target: WorkspaceTarget,
) {
	const workspace = await findMembership(
		ctx.core,
		requireSession(ctx).user.id,
		target,
	);
	if (!workspace) {
		throw appError("WORKSPACE_NOT_FOUND", 404, "Workspace unavailable.");
	}
	return workspace;
}

export async function openWorkspace(
	ctx: RequestContext,
	organizationId: WorkspaceId,
) {
	const workspace = await requireWorkspace(ctx, { id: organizationId });
	const db = await getWorkspaceDb(ctx.env, workspace);
	return { db, core: ctx.core, workspace, user: requireSession(ctx).user };
}

export type WorkspaceScope = Awaited<ReturnType<typeof openWorkspace>>;
export type WorkspaceContext = WorkspaceScope["workspace"];

export async function activeMemberships(core: CoreDatabase, userId: string) {
	const rows = await core
		.select({
			id: organization.id,
			databaseBinding: organization.databaseBinding,
			memberId: organizationMember.id,
		})
		.from(organizationMember)
		.innerJoin(
			organization,
			eq(organization.id, organizationMember.organizationId),
		)
		.where(
			and(
				eq(organizationMember.userId, userId),
				eq(organization.state, "active"),
			),
		);
	return rows.map((row) => ({ ...row, id: workspaceId.parse(row.id) }));
}

export function selectWorkspace(
	core: CoreDatabase,
	{ userId, organizationId }: typeof activeWorkspace.$inferInsert,
) {
	return core
		.insert(activeWorkspace)
		.values({ userId, organizationId })
		.onConflictDoUpdate({
			target: activeWorkspace.userId,
			set: { organizationId },
		});
}
