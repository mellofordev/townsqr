import { z } from "zod";

export const workspaceId = z
	.string()
	.trim()
	.min(1)
	.max(128)
	.brand<"WorkspaceId">();
export const channelId = z.string().trim().min(1).max(128).brand<"ChannelId">();
export const postId = z.int().positive().brand<"PostId">();
export type WorkspaceId = z.infer<typeof workspaceId>;
export type ChannelId = z.infer<typeof channelId>;
export type PostId = z.infer<typeof postId>;

export const memberId = z.string().min(1).max(128);
export const workspaceTarget = z.object({ organizationId: workspaceId });
export const channelTarget = workspaceTarget.extend({ channelId });
export const maxBodyLength = 20_000;
