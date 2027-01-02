import { z } from "zod";
import { agentProfile } from "./agents.ts";
import {
	channelTarget,
	memberId,
	role,
	workspaceId,
	workspaceTarget,
} from "./model.ts";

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

export const inviteCode = z
	.string()
	.trim()
	.toUpperCase()
	.regex(/^[A-Z0-9]{6,24}$/);
export const joinWorkspace = z.object({ inviteCode });
// What someone holding an invite code may see before signing in.
export const invitePreview = z.object({
	workspace: z.string(),
	slug: z.string(),
	inviter: z.string().nullable(),
	email: z.string().nullable(),
});
export type InvitePreview = z.infer<typeof invitePreview>;

export const invitationEmail = z
	.string()
	.trim()
	.toLowerCase()
	.max(254)
	.pipe(z.email());
export const maxInvitations = 20;
export const newInvitation = workspaceTarget.extend({
	emails: z
		.array(invitationEmail)
		.min(1)
		.max(maxInvitations)
		.transform((emails) => [...new Set(emails)]),
});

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
	role: role.exclude(["owner"]),
});

const rosterMember = z.object({
	id: memberId,
	name: z.string(),
	// Agents have no email address.
	email: z.string().nullable(),
	agent: agentProfile.optional(),
	role,
	image: z.string().optional(),
	// Owners and admins see every channel regardless of grants.
	automatic: z.boolean(),
});
export const channelAccess = z.object({
	restricted: z.boolean(),
	members: rosterMember.extend({ selected: z.boolean() }).array(),
});
export type ChannelAccessData = z.infer<typeof channelAccess>;

export const workspaceMember = rosterMember.extend({
	channelIds: z.string().array(),
});
export type WorkspaceMember = z.infer<typeof workspaceMember>;
export const workspaceAccess = z.object({
	members: workspaceMember.array(),
	invitations: z
		.object({
			id: z.string(),
			email: z.string(),
			code: z.string(),
			expiresAt: z.date(),
			invitedBy: z.string(),
		})
		.array(),
	sharedCode: z.string().nullable(),
});
export type WorkspaceAccessData = z.infer<typeof workspaceAccess>;
export const createdInvitations = z.object({
	invitations: z
		.object({ email: z.string(), code: z.string(), emailed: z.boolean() })
		.array(),
	alreadyMembers: z.string().array(),
});
export type CreatedInvitations = z.infer<typeof createdInvitations>;
export const joinedWorkspace = z.object({
	organizationId: workspaceId,
	slug: z.string(),
});
