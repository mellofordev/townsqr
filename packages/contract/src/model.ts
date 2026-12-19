import { z } from "zod";

export const workspaceId = z
	.string()
	.trim()
	.min(1)
	.max(128)
	.brand<"WorkspaceId">();
export const channelId = z.string().trim().min(1).max(128).brand<"ChannelId">();
// Time-ordered IDs double as pagination cursors and cannot be enumerated.
export const postId = z.uuid({ version: "v7" }).brand<"PostId">();
export const messageId = z.uuid({ version: "v7" }).brand<"MessageId">();
export type WorkspaceId = z.infer<typeof workspaceId>;
export type ChannelId = z.infer<typeof channelId>;
export type PostId = z.infer<typeof postId>;
export type MessageId = z.infer<typeof messageId>;

export const slug = z
	.string()
	.min(1)
	.max(64)
	.regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
export const memberId = z.string().min(1).max(128);
export const role = z.enum(["owner", "admin", "member"]);
export type Role = z.infer<typeof role>;
export const workspaceTarget = z.object({ organizationId: workspaceId });
export const channelTarget = workspaceTarget.extend({ channelId });
export const maxBodyLength = 20_000;

export function slugify(name: string) {
	return name
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/^-|-$/g, "")
		.slice(0, 48)
		.replace(/-$/, "");
}
