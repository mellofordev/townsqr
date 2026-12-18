import { createServerFn } from "@tanstack/react-start";
import { and, eq } from "drizzle-orm";
import { getWorkspaceDb } from "#/db/index.ts";
import { organization, organizationMember } from "#/db/schema.ts";
import { joinWorkspace, workspaceId } from "#/lib/model.ts";
import {
	createRequestContext,
	requireSession,
	selectWorkspace,
} from "#/server/context.ts";
import { appError } from "#/server/errors.ts";
import { notify } from "#/server/realtime.ts";

export const acceptOrganizationInvite = createServerFn({ method: "POST" })
	.validator(joinWorkspace)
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

		await getWorkspaceDb(ctx.env, workspace);
		// Rejoining selects the workspace without changing an existing role.
		const membership = {
			organizationId: workspace.id,
			userId: session.user.id,
		};
		const [joined] = await ctx.core.batch([
			ctx.core
				.insert(organizationMember)
				.values({ id: crypto.randomUUID(), ...membership })
				.onConflictDoNothing({
					target: [
						organizationMember.organizationId,
						organizationMember.userId,
					],
				})
				.returning({ id: organizationMember.id }),
			selectWorkspace(ctx.core, membership),
		]);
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
