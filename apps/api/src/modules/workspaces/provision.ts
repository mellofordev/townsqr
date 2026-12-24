import { slugify } from "@townsqr/contract/model";
import { type newWorkspace, reservedSlugs } from "@townsqr/contract/workspace";
import { and, eq, sql } from "drizzle-orm";
import type { z } from "zod";
import { type RequestContext, requireSession } from "#/core/context.ts";
import { appError } from "#/core/errors.ts";
import { newInviteCode } from "#/core/ids.ts";
import { organization, organizationMember } from "#/db/schema/core.ts";
import { workspaceStub } from "#/engine/client.ts";
import { selectWorkspace } from "#/modules/workspaces/membership.ts";

type WorkspaceSetup = z.infer<typeof newWorkspace>;

// Workspace URLs keep the slug chosen at creation, even after a rename.
async function availableSlug(ctx: RequestContext, setup: WorkspaceSetup) {
	const base = setup.slug ?? (slugify(setup.name) || "workspace");
	const taken =
		reservedSlugs.has(base) ||
		(await ctx.core
			.select({ id: organization.id })
			.from(organization)
			.where(eq(organization.slug, base))
			.get());
	if (!taken) return base;
	if (setup.slug)
		throw appError("WORKSPACE_SLUG_TAKEN", 409, "That workspace URL is taken.");
	return `${base}-${crypto.randomUUID().slice(0, 6)}`;
}

async function reserve(
	ctx: RequestContext,
	owner: string,
	setup: WorkspaceSetup,
) {
	// A retry with a pending reservation hits the unique creator index and
	// resumes the original setup.
	const slug = await availableSlug(ctx, setup);
	await ctx.core.run(sql`
		INSERT INTO organization (id, slug, created_by_user_id, name, type, invite_code)
		SELECT ${crypto.randomUUID()}, ${slug}, ${owner}, ${setup.name}, 'team', ${newInviteCode()}
		WHERE NOT EXISTS (SELECT 1 FROM organization_member WHERE user_id = ${owner})
		ON CONFLICT DO NOTHING
	`);
	const pending = await ctx.core
		.select({ id: organization.id, slug: organization.slug })
		.from(organization)
		.where(
			and(
				eq(organization.createdByUserId, owner),
				eq(organization.state, "provisioning"),
			),
		)
		.get();
	if (pending) return pending;
	throw appError(
		"WORKSPACE_FORBIDDEN",
		403,
		"This account already belongs to a workspace.",
	);
}

// The workspace object seeds its own tables before core activates the
// workspace. If activation fails, a retry resumes with the same object.
export async function provisionWorkspace(
	ctx: RequestContext,
	setup: WorkspaceSetup,
) {
	const { user } = requireSession(ctx);
	const workspace = await reserve(ctx, user.id, setup);
	const organizationId = workspace.id;
	await workspaceStub(ctx.env, organizationId).initialize(
		organizationId,
		user.id,
	);
	await ctx.core.batch([
		ctx.core
			.update(organization)
			.set({ state: "active", updatedAt: new Date() })
			.where(
				and(
					eq(organization.id, organizationId),
					eq(organization.state, "provisioning"),
				),
			),
		ctx.core
			.insert(organizationMember)
			.values({
				id: crypto.randomUUID(),
				organizationId,
				userId: user.id,
				role: "owner",
			})
			.onConflictDoNothing(),
		selectWorkspace(ctx.core, { userId: user.id, organizationId }),
	]);
	return workspace;
}
