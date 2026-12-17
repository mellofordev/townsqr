import { createServerFn } from "@tanstack/react-start";
import { and, eq } from "drizzle-orm";
import { getWorkspaceDb } from "#/db/index.ts";
import { organizationInvite } from "#/db/schema/workspace.ts";
import { organization, organizationMember } from "#/db/schema.ts";
import {
	createRequestContext,
	requireSession,
	selectWorkspace,
} from "#/server/context.ts";
import { appError } from "#/server/errors.ts";
import { validateAcceptOrganizationInvite } from "#/server/validators/invites.ts";

export const acceptOrganizationInvite = createServerFn({ method: "POST" })
	.validator(validateAcceptOrganizationInvite)
	.handler(async ({ data }) => {
		const ctx = await createRequestContext();
		const session = requireSession(ctx);
		const inviteCode = data.inviteCode;

		const [workspace] = await ctx.core
			.select()
			.from(organization)
			.where(
				and(
					eq(organization.inviteCode, inviteCode),
					eq(organization.state, "active"),
				),
			);
		if (!workspace) {
			throw appError("INVITE_NOT_FOUND", 404, "Invite code was not found.");
		}

		const db = await getWorkspaceDb(ctx.env, workspace);
		const pending = and(
			eq(organizationInvite.organizationId, workspace.id),
			eq(organizationInvite.email, session.user.email.toLowerCase()),
			eq(organizationInvite.inviteCode, inviteCode),
			eq(organizationInvite.status, "pending"),
		);
		const [invite] = await db
			.select({ id: organizationInvite.id, role: organizationInvite.role })
			.from(organizationInvite)
			.where(pending);
		// Membership is authoritative. A retried join can finish marking an invite
		// accepted without changing the user's role or creating another membership.
		await ctx.core.batch([
			ctx.core
				.insert(organizationMember)
				.values({
					id: crypto.randomUUID(),
					organizationId: workspace.id,
					userId: session.user.id,
					role: invite?.role ?? "member",
				})
				.onConflictDoNothing({
					target: [
						organizationMember.organizationId,
						organizationMember.userId,
					],
				}),
			selectWorkspace(ctx.core, session.user.id, workspace.id),
		]);
		if (invite) {
			await db
				.update(organizationInvite)
				.set({ status: "accepted" })
				.where(and(pending, eq(organizationInvite.id, invite.id)));
		}

		return {
			organizationId: workspace.id,
			organizationName: workspace.name,
		};
	});
