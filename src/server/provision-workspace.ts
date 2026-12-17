import { and, eq, sql } from "drizzle-orm";

import { bindWorkspace, chunks, workspaceBindings } from "#/db/index.ts";
import {
	organizationChannel,
	organizationInvite,
	workspaceIdentity,
} from "#/db/schema/workspace.ts";
import { organization, organizationMember } from "#/db/schema.ts";
import {
	type RequestContext,
	requireSession,
	selectWorkspace,
} from "#/server/context.ts";
import { appError } from "#/server/errors.ts";
import type { WorkspaceSetup } from "#/server/validators/onboarding.ts";

async function reserve(
	ctx: RequestContext,
	owner: string,
	setup: WorkspaceSetup,
) {
	// Pick and claim a deployed binding in one statement. A retry with a pending
	// reservation hits the unique creator index and resumes the original setup.
	const available = workspaceBindings(ctx.env);
	await ctx.core.run(sql`
		INSERT INTO organization (id, created_by_user_id, database_binding, name, type, invite_code)
		SELECT ${crypto.randomUUID()}, ${owner}, slot.value, ${setup.name}, ${setup.type}, ${setup.inviteCode}
		FROM json_each(${JSON.stringify(available)}) AS slot
		WHERE NOT EXISTS (SELECT 1 FROM organization WHERE database_binding = slot.value)
			AND NOT EXISTS (SELECT 1 FROM organization_member WHERE user_id = ${owner})
		LIMIT 1 ON CONFLICT DO NOTHING
	`);

	const pending = await ctx.core
		.select({
			id: organization.id,
			databaseBinding: organization.databaseBinding,
			inviteCode: organization.inviteCode,
			name: organization.name,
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

	const conflict = await ctx.core
		.select({ id: organization.id })
		.from(organization)
		.where(eq(organization.inviteCode, setup.inviteCode))
		.get();
	if (conflict)
		throw appError(
			"INVITE_INVALID",
			409,
			"That workspace code is already taken.",
		);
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
	const [identity] = await db.select().from(workspaceIdentity);
	if (identity && identity.organizationId !== organizationId) {
		throw appError(
			"WORKSPACE_UNAVAILABLE",
			503,
			"Workspace database is already assigned.",
		);
	}

	// The identity and seed data commit together. If activation failed previously,
	// resume from this point without creating a second set of channels or invites.
	if (!identity) {
		await db.batch([
			db.insert(workspaceIdentity).values({ organizationId }),
			...chunks(setup.channels).map((group) =>
				db.insert(organizationChannel).values(
					group.map((channel) => ({
						...channel,
						id: crypto.randomUUID(),
						organizationId,
						createdByUserId: user.id,
					})),
				),
			),
			...chunks(setup.inviteEmails).map((group) =>
				db.insert(organizationInvite).values(
					group.map((email) => ({
						email,
						id: crypto.randomUUID(),
						organizationId,
						invitedByUserId: user.id,
						inviteCode: workspace.inviteCode,
					})),
				),
			),
		]);
	}
	const [activated] = await ctx.core.batch([
		ctx.core
			.update(organization)
			.set({ state: "active", updatedAt: new Date() })
			.where(
				and(
					eq(organization.id, organizationId),
					eq(organization.state, "provisioning"),
				),
			)
			.returning({ id: organization.id }),
		ctx.core
			.insert(organizationMember)
			.values({
				id: crypto.randomUUID(),
				organizationId,
				userId: user.id,
				role: "owner",
			})
			.onConflictDoNothing(),
		selectWorkspace(ctx.core, user.id, organizationId),
	]);

	// Only the request completing activation should dispatch invitation mail.
	const invites = activated.length
		? await db
				.select({ email: organizationInvite.email })
				.from(organizationInvite)
				.where(
					and(
						eq(organizationInvite.organizationId, organizationId),
						eq(organizationInvite.status, "pending"),
					),
				)
		: [];
	return { workspace, inviteEmails: invites.map((i) => i.email) };
}
