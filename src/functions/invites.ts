import { createServerFn } from "@tanstack/react-start";
import { and, eq, exists, gt, or, sql } from "drizzle-orm";
import { getWorkspaceDb } from "#/db/index.ts";
import {
	activeWorkspace,
	organization,
	organizationMember,
	workspaceInvitation,
} from "#/db/schema.ts";
import { createRequestContext, requireSession } from "#/server/context.ts";
import { appError } from "#/server/errors.ts";
import { notify } from "#/server/realtime.ts";
import { joinWorkspace } from "#/types/access.ts";
import { workspaceId } from "#/types/model.ts";

export const acceptOrganizationInvite = createServerFn({ method: "POST" })
	.validator(joinWorkspace)
	.handler(async ({ data }) => {
		const ctx = await createRequestContext();
		const { user } = requireSession(ctx);
		const email = user.email.toLowerCase();
		const eligible = (now: Date) =>
			and(
				eq(organization.state, "active"),
				or(
					and(
						eq(organization.sharedInvitesEnabled, true),
						eq(organization.inviteCode, data.inviteCode),
					),
					eq(
						organization.id,
						ctx.core
							.select({ id: workspaceInvitation.organizationId })
							.from(workspaceInvitation)
							.where(
								and(
									eq(workspaceInvitation.code, data.inviteCode),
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
					target: [
						organizationMember.organizationId,
						organizationMember.userId,
					],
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
	});
