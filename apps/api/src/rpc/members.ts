import type { memberTarget } from "@townsqr/contract/access";
import type { WorkspaceId } from "@townsqr/contract/model";
import { and, desc, eq, gt, inArray, lte, notExists, sql } from "drizzle-orm";
import type { z } from "zod";
import { getWorkspaceDb } from "#/db/index.ts";
import { channelMember } from "#/db/schema/workspace.ts";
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
} from "#/server/authorization/workspace.ts";
import { type RequestContext, requireWorkspace } from "#/server/context.ts";
import { appError } from "#/server/errors.ts";
import { workspaceRoster } from "#/server/people.ts";
import { notify } from "#/server/realtime.ts";
import { os } from "./base.ts";

async function requireManager(ctx: RequestContext, id: WorkspaceId) {
	const workspace = await requireWorkspace(ctx, { id });
	assertCanManageWorkspace(workspace.memberRole);
	return { core: ctx.core, env: ctx.env, workspace };
}

const access = os.members.access.handler(
	async ({ input: data, context: { ctx } }) => {
		const { core, env, workspace } = await requireManager(
			ctx,
			data.organizationId,
		);
		const [members, invitations, grants] = await Promise.all([
			workspaceRoster(core, workspace),
			core
				.select({
					id: workspaceInvitation.id,
					email: workspaceInvitation.email,
					code: workspaceInvitation.code,
					expiresAt: workspaceInvitation.expiresAt,
					invitedBy: workspaceInvitation.invitedBy,
				})
				.from(workspaceInvitation)
				.where(
					and(
						eq(workspaceInvitation.organizationId, workspace.id),
						gt(workspaceInvitation.expiresAt, new Date()),
					),
				)
				.orderBy(desc(workspaceInvitation.createdAt)),
			getWorkspaceDb(env, workspace).then((db) =>
				db.select().from(channelMember),
			),
		]);
		// Read grants once for the whole card, even with many restricted channels.
		const channels = new Map<string, string[]>();
		for (const { memberId, channelId } of grants) {
			const ids = channels.get(memberId) ?? [];
			ids.push(channelId);
			channels.set(memberId, ids);
		}
		return {
			members: members.map((member) => ({
				...member,
				automatic: canManageWorkspace(member.role),
				channelIds: channels.get(member.id) ?? [],
			})),
			invitations,
			sharedCode: workspace.sharedInvitesEnabled ? workspace.inviteCode : null,
		};
	},
);

const invite = os.members.invite.handler(
	async ({ input: data, context: { ctx } }) => {
		const { core, workspace } = await requireManager(ctx, data.organizationId);
		const now = new Date();
		const code = `I${crypto.randomUUID().replaceAll("-", "").slice(0, 23).toUpperCase()}`;
		const existing = core
			.select({ id: organizationMember.id })
			.from(organizationMember)
			.innerJoin(user, eq(user.id, organizationMember.userId))
			.where(
				and(
					eq(organizationMember.organizationId, workspace.id),
					eq(user.email, data.email),
				),
			);
		// Never replace an outstanding link or invite someone who already joined.
		const [, [invitation]] = await core.batch([
			core
				.delete(workspaceInvitation)
				.where(
					and(
						eq(workspaceInvitation.organizationId, workspace.id),
						lte(workspaceInvitation.expiresAt, now),
					),
				),
			core
				.insert(workspaceInvitation)
				.select(sql`
				select ${crypto.randomUUID()}, ${workspace.id}, ${data.email}, ${code},
					${workspace.memberId}, ${now.getTime()}, ${now.getTime() + 7 * 86400000}
				where ${notExists(existing)}
			`)
				.onConflictDoNothing({
					target: [
						workspaceInvitation.organizationId,
						workspaceInvitation.email,
					],
				})
				.returning({
					code: workspaceInvitation.code,
					email: workspaceInvitation.email,
				}),
		]);
		if (!invitation)
			throw appError(
				"INVITE_CONFLICT",
				409,
				"This email is already invited or a member.",
			);
		return invitation;
	},
);

const revokeInvitation = os.members.revokeInvitation.handler(
	async ({ input: data, context: { ctx } }) => {
		const { core, workspace } = await requireManager(ctx, data.organizationId);
		const [deleted] = await core
			.delete(workspaceInvitation)
			.where(
				and(
					eq(workspaceInvitation.id, data.invitationId),
					eq(workspaceInvitation.organizationId, workspace.id),
				),
			)
			.returning({ id: workspaceInvitation.id });
		if (!deleted)
			throw appError(
				"INVITE_NOT_FOUND",
				404,
				"This invitation is no longer pending.",
			);
	},
);

const changeSharedInvite = os.members.changeSharedInvite.handler(
	async ({ input: data, context: { ctx } }) => {
		const { core, workspace } = await requireManager(ctx, data.organizationId);
		// A previously shared code never starts working again after re-enabling.
		const [updated] = await core
			.update(organization)
			.set({
				sharedInvitesEnabled: data.action !== "disable",
				inviteCode: crypto
					.randomUUID()
					.replaceAll("-", "")
					.slice(0, 20)
					.toUpperCase(),
				updatedAt: new Date(),
			})
			.where(
				and(
					eq(organization.id, workspace.id),
					eq(organization.sharedInvitesEnabled, data.action !== "enable"),
				),
			)
			.returning({ id: organization.id });
		if (!updated)
			throw appError(
				"INVITE_CONFLICT",
				409,
				"Shared invite settings have changed. Refresh and try again.",
			);
		await notify(workspace, { type: "workspace.changed" });
	},
);

async function editableMember(
	ctx: RequestContext,
	{ organizationId, memberId }: z.infer<typeof memberTarget>,
) {
	const { core, workspace } = await requireManager(ctx, organizationId);
	if (workspace.memberRole !== "owner")
		throw appError(
			"WORKSPACE_FORBIDDEN",
			403,
			"Only workspace owners can manage members.",
		);
	const where = and(
		eq(organizationMember.organizationId, workspace.id),
		eq(organizationMember.id, memberId),
		inArray(organizationMember.role, ["admin", "member"]),
	);
	return { core, workspace, where };
}

function missingMember() {
	return appError("MEMBER_NOT_FOUND", 404, "This member cannot be changed.");
}

const changeRole = os.members.changeRole.handler(
	async ({ input: data, context: { ctx } }) => {
		const { core, workspace, where } = await editableMember(ctx, data);
		const [updated] = await core
			.update(organizationMember)
			.set({ role: data.role })
			.where(where)
			.returning({ id: organizationMember.id });
		if (!updated) throw missingMember();
		await notify(workspace, {
			type: "workspace.changed",
			roleChanged: updated.id,
		});
	},
);

const remove = os.members.remove.handler(
	async ({ input: data, context: { ctx } }) => {
		const { core, workspace, where } = await editableMember(ctx, data);
		const [member] = await core
			.select({ userId: organizationMember.userId })
			.from(organizationMember)
			.where(where);
		if (!member) throw missingMember();
		// Deleting the selected membership cascades to active_workspace. Pick a
		// remaining workspace only if this account no longer has a selection.
		const [[removed]] = await core.batch([
			core
				.delete(organizationMember)
				.where(where)
				.returning({ id: organizationMember.id }),
			core
				.insert(activeWorkspace)
				.select(sql`
				select ${organizationMember.userId}, ${organizationMember.organizationId}
				from ${organizationMember}
				join ${organization} on ${organization.id} = ${organizationMember.organizationId}
				where ${organizationMember.userId} = ${member.userId} and ${organization.state} = 'active'
				order by ${organizationMember.createdAt} limit 1
			`)
				.onConflictDoNothing(),
		]);
		if (!removed) throw missingMember();
		await notify(workspace, {
			type: "workspace.changed",
			removedMember: removed.id,
		});
	},
);

export const members = {
	access,
	invite,
	revokeInvitation,
	changeSharedInvite,
	changeRole,
	remove,
};
