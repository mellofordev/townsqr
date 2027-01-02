import { z } from "zod";
import { agentProfile } from "./agents.ts";
import { channelIcon } from "./channel-icon.ts";
import {
	channelId,
	channelTarget,
	memberId,
	role,
	slug,
	slugify,
	workspaceId,
	workspaceTarget,
} from "./model.ts";
import { customStatus, presence } from "./presence.ts";

// Top-level routes that a workspace slug must never shadow.
export const reservedSlugs = new Set([
	"api",
	"assets",
	"forgot-password",
	"join",
	"login",
	"onboarding",
	"reset-password",
	"signup",
]);

export const workspaceName = z.string().trim().min(2).max(80);
export const channelName = z
	.string()
	.trim()
	.min(2)
	.max(40)
	.regex(/[a-z0-9]/i)
	.transform((name) => name.replace(/\s+/g, " "));

export const workspaceSlug = slug
	.max(48)
	.refine((value) => !reservedSlugs.has(value), "This URL is reserved.");
export const newWorkspace = z.object({
	name: workspaceName,
	slug: workspaceSlug.optional(),
});
export const workspaceLookup = z.object({ slug });
export const workspaceRename = workspaceTarget.extend({ name: workspaceName });
export const logoChange = workspaceTarget.and(
	z.union([
		z.object({ remove: z.literal(true) }),
		z.object({
			logo: z
				.file()
				.mime("image/png")
				.max(320 * 1024),
		}),
	]),
);

export const newChannel = workspaceTarget
	.extend({ name: channelName })
	.transform(({ organizationId, name }) => ({
		organizationId,
		name,
		slug: slugify(name),
	}));
export const channelRename = newChannel.and(channelTarget);
export const channelIconChange = channelTarget.extend({
	icon: channelIcon.nullable(),
});

const image = z.string().optional();
export const channel = z.object({
	id: channelId,
	name: z.string(),
	slug: z.string(),
	restricted: z.boolean(),
	icon: channelIcon.nullable(),
});
export type Channel = z.infer<typeof channel>;

export const workspaceChoice = z.object({
	id: workspaceId,
	slug: z.string(),
	name: z.string(),
	logo: image,
});
export type WorkspaceChoice = z.infer<typeof workspaceChoice>;

export const workspaceList = z.object({
	items: workspaceChoice.array(),
	// The last workspace a person created, joined or opened from the switcher.
	defaultSlug: z.string().nullable(),
});

export const workspace = workspaceChoice.extend({
	role,
	canManageWorkspace: z.boolean(),
	inviteCode: z.string().nullable(),
	user: z.object({
		id: z.string(),
		memberId,
		name: z.string(),
		email: z.string(),
		image,
		presence,
	}),
	channels: channel.array(),
});
export type Workspace = z.infer<typeof workspace>;
export type WorkspaceView = { workspace: Workspace; channel: Channel | null };

export const person = z.object({
	memberId,
	name: z.string(),
	role,
	image,
	status: customStatus.nullable(),
	agent: agentProfile.optional(),
});
export type Person = z.infer<typeof person>;

export const createdWorkspace = z.object({
	organizationId: workspaceId,
	slug: z.string(),
});
export const createdChannel = z.object({ slug: z.string() });
