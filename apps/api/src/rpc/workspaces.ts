import { workspaceId } from "@townsqr/contract/model";
import { and, asc, eq, exists, gt, or, sql } from "drizzle-orm";
import { getWorkspaceDb } from "#/db/index.ts";
import { organizationChannel } from "#/db/schema/workspace.ts";
import {
	activeWorkspace,
	organization,
	organizationMember,
	user,
	workspaceInvitation,
} from "#/db/schema.ts";
import {
	assertCanManageWorkspace,
	canManageWorkspace,
	visibleChannel,
} from "#/server/authorization/workspace.ts";
import { avatarFor } from "#/server/avatar-url.ts";
import {
	type CoreDatabase,
	type RequestContext,
	requireSession,
	requireWorkspace,
	selectWorkspace,
} from "#/server/context.ts";
import { destroyWorkspace } from "#/server/destroy-workspace.ts";
import { appError } from "#/server/errors.ts";
import { workspacePeople } from "#/server/people.ts";
import { provisionWorkspace } from "#/server/provision-workspace.ts";
import { notify } from "#/server/realtime.ts";
import { saveWorkspaceLogo } from "#/server/workspace-logo.ts";
import { os } from "./base.ts";

function logoFor({ id, logoId }: { id: string; logoId: string | null }): {
	logo?: string;
} {
	return logoId
		? {
				logo: `/api/workspace-logo?workspace=${encodeURIComponent(id)}&v=${logoId}`,
			}
		: {};
}

async function memberships(core: CoreDatabase, userId: string) {
	const [rows, selected] = await Promise.all([
		core
			.select({
				id: organization.id,
				slug: organization.slug,
				name: organization.name,
				logoId: organization.logoId,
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
			)
			.orderBy(asc(organization.name)),
		core
			.select({ id: activeWorkspace.organizationId })
			.from(activeWorkspace)
			.where(eq(activeWorkspace.userId, userId))
			.get(),
	]);
	const items = rows.map((item) => ({
		id: workspaceId.parse(item.id),
		slug: item.slug,
		name: item.name,
		...logoFor(item),
	}));
	const preferred = items.find((item) => item.id === selected?.id) ?? items[0];
	return { items, defaultSlug: preferred?.slug ?? null };
}

async function joinWithCode(ctx: RequestContext, inviteCode: string) {
	const { user } = requireSession(ctx);
	const email = user.email.toLowerCase();
	const eligible = (now: Date) =>
		and(
			eq(organization.state, "active"),
			or(
				and(
					eq(organization.sharedInvitesEnabled, true),
					eq(organization.inviteCode, inviteCode),
				),
				eq(
					organization.id,
					ctx.core
						.select({ id: workspaceInvitation.organizationId })
						.from(workspaceInvitation)
						.where(
							and(
								eq(workspaceInvitation.code, inviteCode),
								eq(workspaceInvitation.email, email),
								gt(workspaceInvitation.expiresAt, now),
							),
						),
				),
			),
		);
	const [workspace] = await ctx.core
		.select({
			id: organization.id,
			slug: organization.slug,
			databaseBinding: organization.databaseBinding,
		})
		.from(organization)
		.where(eligible(new Date()));
	const invalid = () =>
		appError(
			"INVITE_NOT_FOUND",
			404,
			"This invite is unavailable for your account.",
		);
	if (!workspace) throw invalid();
	await getWorkspaceDb(ctx.env, workspace);

	// Recheck the link inside the batch in case it was disabled, used or
	// revoked during the binding check. Rejoining preserves an existing role.
	const valid = and(eq(organization.id, workspace.id), eligible(new Date()));
	const [joined, selected] = await ctx.core.batch([
		ctx.core
			.insert(organizationMember)
			.select(sql`
			select ${crypto.randomUUID()}, ${organization.id}, ${user.id}, 'member', ${Date.now()}
			from ${organization} where ${valid}
		`)
			.onConflictDoNothing({
				target: [organizationMember.organizationId, organizationMember.userId],
			})
			.returning({ id: organizationMember.id }),
		ctx.core
			.insert(activeWorkspace)
			.select(sql`
			select ${user.id}, ${organization.id} from ${organization} where ${valid}
		`)
			.onConflictDoUpdate({
				target: activeWorkspace.userId,
				set: { organizationId: workspace.id },
			})
			.returning({ id: activeWorkspace.organizationId }),
		// Joining via the shared link also resolves a pending invitation.
		ctx.core.delete(workspaceInvitation).where(
			and(
				eq(workspaceInvitation.organizationId, workspace.id),
				eq(workspaceInvitation.email, email),
				exists(
					ctx.core
						.select({ id: organizationMember.id })
						.from(organizationMember)
						.where(
							and(
								eq(organizationMember.organizationId, workspace.id),
								eq(organizationMember.userId, user.id),
							),
						),
				),
			),
		),
	]);
	if (!selected.length) throw invalid();
	if (joined.length) {
		await notify(
			{
				id: workspaceId.parse(workspace.id),
				databaseBinding: workspace.databaseBinding,
			},
			{ type: "workspace.changed" },
		);
	}
	return {
		organizationId: workspaceId.parse(workspace.id),
		slug: workspace.slug,
	};
}

export const workspaces = {
	list: os.workspaces.list.handler(({ context: { ctx } }) =>
		memberships(ctx.core, requireSession(ctx).user.id),
	),
	get: os.workspaces.get.handler(async ({ input, context: { ctx } }) => {
		const { user } = requireSession(ctx);
		const workspace = await requireWorkspace(ctx, { slug: input.slug });
		const db = await getWorkspaceDb(ctx.env, workspace);
		const channels = await db
			.select({
				id: organizationChannel.id,
				name: organizationChannel.name,
				slug: organizationChannel.slug,
				restricted: organizationChannel.restricted,
			})
			.from(organizationChannel)
			.where(visibleChannel(workspace))
			.orderBy(asc(organizationChannel.name));
		const manager = canManageWorkspace(workspace.memberRole);
		return {
			id: workspace.id,
			slug: workspace.slug,
			name: workspace.name,
			...logoFor(workspace),
			role: workspace.memberRole,
			canManageWorkspace: manager,
			inviteCode:
				manager && workspace.sharedInvitesEnabled ? workspace.inviteCode : null,
			user: {
				id: user.id,
				name: user.name,
				email: user.email,
				...avatarFor(workspace.memberId, user.image),
			},
			channels,
		};
	}),
	// One workspace per account while capacity is provisioned by hand.
	create: os.workspaces.create.handler(async ({ input, context: { ctx } }) => {
		const { user } = requireSession(ctx);
		const { items, defaultSlug } = await memberships(ctx.core, user.id);
		const existing = items.find((item) => item.slug === defaultSlug);
		if (existing) return { organizationId: existing.id, slug: existing.slug };
		const workspace = await provisionWorkspace(ctx, input);
		return {
			organizationId: workspaceId.parse(workspace.id),
			slug: workspace.slug,
		};
	}),
	join: os.workspaces.join.handler(({ input, context: { ctx } }) =>
		joinWithCode(ctx, input.inviteCode),
	),
	previewInvite: os.workspaces.previewInvite.handler(
		async ({ input: { inviteCode }, context: { ctx } }) => {
			const shared = await ctx.core
				.select({ workspace: organization.name })
				.from(organization)
				.where(
					and(
						eq(organization.inviteCode, inviteCode),
						eq(organization.sharedInvitesEnabled, true),
						eq(organization.state, "active"),
					),
				)
				.get();
			if (shared) return { ...shared, inviter: null, email: null };
			const personal = await ctx.core
				.select({
					workspace: organization.name,
					inviter: user.name,
					email: workspaceInvitation.email,
				})
				.from(workspaceInvitation)
				.innerJoin(
					organization,
					eq(organization.id, workspaceInvitation.organizationId),
				)
				.innerJoin(
					organizationMember,
					eq(organizationMember.id, workspaceInvitation.invitedBy),
				)
				.innerJoin(user, eq(user.id, organizationMember.userId))
				.where(
					and(
						eq(workspaceInvitation.code, inviteCode),
						gt(workspaceInvitation.expiresAt, new Date()),
						eq(organization.state, "active"),
					),
				)
				.get();
			if (!personal)
				throw appError(
					"INVITE_NOT_FOUND",
					404,
					"This invite has expired or is no longer valid.",
				);
			return personal;
		},
	),
	setDefault: os.workspaces.setDefault.handler(
		async ({ input, context: { ctx } }) => {
			const workspace = await requireWorkspace(ctx, {
				id: input.organizationId,
			});
			await selectWorkspace(ctx.core, {
				userId: requireSession(ctx).user.id,
				organizationId: workspace.id,
			});
		},
	),
	rename: os.workspaces.rename.handler(async ({ input, context: { ctx } }) => {
		const workspace = await requireWorkspace(ctx, { id: input.organizationId });
		assertCanManageWorkspace(workspace.memberRole);
		await ctx.core
			.update(organization)
			.set({ name: input.name, updatedAt: new Date() })
			.where(eq(organization.id, workspace.id));
		await notify(workspace, { type: "workspace.changed" });
	}),
	setLogo: os.workspaces.setLogo.handler(({ input, context: { ctx } }) =>
		saveWorkspaceLogo(ctx, input),
	),
	remove: os.workspaces.remove.handler(async ({ input, context: { ctx } }) => {
		const workspace = await requireWorkspace(ctx, { id: input.organizationId });
		if (workspace.memberRole !== "owner")
			throw appError(
				"WORKSPACE_FORBIDDEN",
				403,
				"Only workspace owners can delete a workspace.",
			);
		await destroyWorkspace(ctx.core, ctx.env, workspace);
	}),
	people: os.workspaces.people.handler(async ({ input, context: { ctx } }) =>
		workspacePeople(
			ctx.core,
			await requireWorkspace(ctx, { id: input.organizationId }),
		),
	),
};
