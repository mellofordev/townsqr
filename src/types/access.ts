import { z } from "zod";
import type { getChannelAccess } from "#/functions/channel-access.ts";
import type { getWorkspaceAccess } from "#/functions/workspace-admin.ts";
import { channelTarget, memberId, workspaceTarget } from "#/types/model.ts";

export type ChannelAccessData = Awaited<ReturnType<typeof getChannelAccess>>;
export type WorkspaceAccessData = Awaited<
	ReturnType<typeof getWorkspaceAccess>
>;
export type WorkspaceMember = WorkspaceAccessData["members"][number];

export const channelGrant = channelTarget.extend({
	memberId,
	granted: z.boolean(),
});
const channelAccessChange = z.union([
	z.object({ restricted: z.boolean() }),
	// A settings draft changes only the selected members. Its visibility
	// must still match the channel when the server applies the edits.
	z
		.object({
			wasRestricted: z.boolean(),
			grant: z.array(memberId),
			revoke: z.array(memberId),
		})
		.refine(({ grant, revoke }) => {
			const removed = new Set(revoke);
			return !grant.some((id) => removed.has(id));
		}, "A member cannot be granted and revoked at the same time."),
]);
export const channelAccessInput = channelTarget.and(channelAccessChange);
export type ChannelGrant = z.input<typeof channelGrant>;
export type GrantChange = Pick<ChannelGrant, "memberId" | "granted">;
export type ChannelAccessChange = z.input<typeof channelAccessChange>;
export type ChannelAccessInput = z.input<typeof channelAccessInput>;

export const joinWorkspace = z.object({
	inviteCode: z
		.string()
		.trim()
		.toUpperCase()
		.regex(/^[A-Z0-9]{6,24}$/),
});
export const inviteSearch = joinWorkspace.partial().catch({});

export const invitationEmail = z
	.string()
	.trim()
	.toLowerCase()
	.max(254)
	.pipe(z.email());
export const newInvitation = workspaceTarget.extend({ email: invitationEmail });
export const invitationTarget = workspaceTarget.extend({
	invitationId: z.uuid(),
});
export const sharedInviteAction = z.enum(["enable", "disable", "reset"]);
export type SharedInviteAction = z.infer<typeof sharedInviteAction>;
export const sharedInviteChange = workspaceTarget.extend({
	action: sharedInviteAction,
});
export const memberTarget = workspaceTarget.extend({ memberId });
export const memberRoleChange = memberTarget.extend({
	role: z.enum(["admin", "member"]),
});
