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
import { type WorkspaceId, workspaceId } from "#/types/model.ts";

export type AuthSession = Awaited<ReturnType<typeof auth.api.getSession>>;
export type CoreDatabase = ReturnType<typeof getCoreDb>;

export interface RequestContext {
	core: CoreDatabase;
	env: AppEnv;
	session: AuthSession;
}

export async function createRequestContext(): Promise<RequestContext> {
	const [{ getRequest }, { auth }] = await Promise.all([
		import("@tanstack/react-start/server"),
		import("#/server/auth.ts"),
	]);

	const request = getRequest();
	const session = await auth.api.getSession({ headers: request.headers });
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

// The client supplies an organization ID, never a database binding.
// Without an explicit ID, resolve the workspace last selected on create/join.
export async function getWorkspaceContext(
	ctx: RequestContext,
	organizationId?: WorkspaceId,
) {
	const { user } = requireSession(ctx);
	const selectedId =
		organizationId ??
		ctx.core
			.select({ id: activeWorkspace.organizationId })
			.from(activeWorkspace)
			.where(eq(activeWorkspace.userId, user.id));

	const [workspace] = await ctx.core
		.select({
			id: organization.id,
			databaseBinding: organization.databaseBinding,
			inviteCode: organization.inviteCode,
			sharedInvitesEnabled: organization.sharedInvitesEnabled,
			memberId: organizationMember.id,
			memberRole: organizationMember.role,
			name: organization.name,
			logoId: organization.logoId,
		})
		.from(organizationMember)
		.innerJoin(
			organization,
			eq(organizationMember.organizationId, organization.id),
		)
		.where(
			and(
				eq(organizationMember.userId, user.id),
				eq(organization.id, selectedId),
				eq(organization.state, "active"),
			),
		);

	return workspace
		? { ...workspace, id: workspaceId.parse(workspace.id) }
		: null;
}

export async function requireWorkspace(
	ctx: RequestContext,
	organizationId: WorkspaceId,
) {
	const workspace = await getWorkspaceContext(ctx, organizationId);
	if (!workspace) {
		throw appError("WORKSPACE_NOT_FOUND", 404, "Workspace unavailable.");
	}
	return workspace;
}

export async function openWorkspace(organizationId: WorkspaceId) {
	const ctx = await createRequestContext();
	const workspace = await requireWorkspace(ctx, organizationId);
	const db = await getWorkspaceDb(ctx.env, workspace);
	return { db, core: ctx.core, workspace, user: requireSession(ctx).user };
}

export type WorkspaceScope = Awaited<ReturnType<typeof openWorkspace>>;
export type WorkspaceContext = WorkspaceScope["workspace"];
