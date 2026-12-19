import { type WorkspaceId, workspaceId } from "@townsqr/contract/model";
import { and, eq } from "drizzle-orm";
import { getCoreDb, getWorkspaceDb } from "#/db/index.ts";
import {
	activeWorkspace,
	organization,
	organizationMember,
} from "#/db/schema.ts";
import type { auth } from "#/server/auth.ts";
import { type AppEnv, getEnv } from "#/server/env.ts";
import { appError } from "#/server/errors.ts";

export type AuthSession = Awaited<ReturnType<typeof auth.api.getSession>>;
export type CoreDatabase = ReturnType<typeof getCoreDb>;

export interface RequestContext {
	core: CoreDatabase;
	env: AppEnv;
	session: AuthSession;
}

export async function createRequestContext(
	headers: Headers,
): Promise<RequestContext> {
	const { auth } = await import("#/server/auth.ts");
	const session = await auth.api.getSession({ headers });
	const env = getEnv();
	return { core: getCoreDb(env), env, session };
}

export function requireSession(ctx: RequestContext) {
	if (!ctx.session) {
		throw appError("AUTH_REQUIRED", 401, "You need to be signed in.");
	}
	return ctx.session;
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
	target: { id: WorkspaceId } | { slug: string },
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
	target: { id: WorkspaceId } | { slug: string },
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
