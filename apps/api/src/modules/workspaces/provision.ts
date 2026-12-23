import { slugify } from "@townsqr/contract/model";
import { type newWorkspace, reservedSlugs } from "@townsqr/contract/workspace";
import { and, eq, sql } from "drizzle-orm";
import type { z } from "zod";
import { type RequestContext, requireSession } from "#/core/context.ts";
import { appError } from "#/core/errors.ts";
import { newChannelId, newInviteCode } from "#/core/ids.ts";
import { bindWorkspace, workspaceBindings } from "#/db/client.ts";
import { organization, organizationMember } from "#/db/schema/core.ts";
import {
	organizationChannel,
	workspaceIdentity,
} from "#/db/schema/workspace.ts";
import { wipeWorkspaceDatabase } from "#/modules/workspaces/destroy.ts";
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
	// Pick and claim a deployed binding in one statement. A retry with a pending
	// reservation hits the unique creator index and resumes the original setup.
	const available = workspaceBindings(ctx.env);
	const inviteCode = newInviteCode();
	const slug = await availableSlug(ctx, setup);
	await ctx.core.run(sql`
		INSERT INTO organization (id, slug, created_by_user_id, database_binding, name, type, invite_code)
		SELECT ${crypto.randomUUID()}, ${slug}, ${owner}, slot.value, ${setup.name}, 'team', ${inviteCode}
		FROM json_each(${JSON.stringify(available)}) AS slot
		WHERE NOT EXISTS (SELECT 1 FROM organization WHERE database_binding = slot.value)
			AND NOT EXISTS (SELECT 1 FROM organization_member WHERE user_id = ${owner})
		LIMIT 1 ON CONFLICT DO NOTHING
	`);

	const pending = await ctx.core
		.select({
			id: organization.id,
			slug: organization.slug,
			databaseBinding: organization.databaseBinding,
		})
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
		"WORKSPACE_UNAVAILABLE",
		503,
		"No workspace database is available. Ask the operator to add capacity.",
	);
}

export async function provisionWorkspace(
	ctx: RequestContext,
	setup: WorkspaceSetup,
) {
	const { user } = requireSession(ctx);
	const workspace = await reserve(ctx, user.id, setup);
	const organizationId = workspace.id;
	const db = bindWorkspace(ctx.env, workspace.databaseBinding);
	let [identity] = await db.select().from(workspaceIdentity);
	if (identity && identity.organizationId !== organizationId) {
		const assigned = await ctx.core
			.select({ id: organization.id })
			.from(organization)
			.where(eq(organization.id, identity.organizationId))
			.get();
		if (assigned)
			throw appError(
				"WORKSPACE_UNAVAILABLE",
				503,
				"Workspace database is already assigned.",
			);
		// Left behind by a deleted workspace whose cleanup did not finish.
		await wipeWorkspaceDatabase(
			ctx.env,
			workspace.databaseBinding,
			identity.organizationId,
		);
		identity = undefined;
	}

	// The identity and seed data commit together. If activation failed previously,
	// resume from this point without creating a second set of channels.
	if (!identity) {
		await db.batch([
			db.insert(workspaceIdentity).values({ organizationId }),
			db.insert(organizationChannel).values({
				id: newChannelId(),
				organizationId,
				name: "general",
				slug: "general",
				createdByUserId: user.id,
			}),
		]);
	}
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
