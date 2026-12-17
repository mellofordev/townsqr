import { z } from "zod";

export const workspaceId = z
	.string()
	.trim()
	.min(1)
	.max(128)
	.brand<"WorkspaceId">();
export const channelId = z.string().trim().min(1).max(128).brand<"ChannelId">();
export const postId = z.int().positive().brand<"PostId">();
export type PostId = z.infer<typeof postId>;

export const reactions = ["👍", "❤️", "😂", "🎉", "👏", "👀"] as const;
export const emoji = z.enum(reactions);
export type Emoji = z.infer<typeof emoji>;

export const newWorkspace = z.object({
	name: z.string().trim().min(2).max(80),
});
export const joinWorkspace = z.object({
	inviteCode: z
		.string()
		.trim()
		.toUpperCase()
		.regex(/^[A-Z0-9]{6,24}$/),
});
export const inviteSearch = joinWorkspace.partial().catch({});
export const newChannel = z
	.object({
		organizationId: workspaceId,
		name: z
			.string()
			.trim()
			.min(2)
			.max(40)
			.regex(/[a-z0-9]/i)
			.transform((name) => name.replace(/\s+/g, " ")),
	})
	.transform(({ organizationId, name }) => ({
		organizationId,
		name,
		slug: name
			.toLowerCase()
			.replace(/[^a-z0-9]+/g, "-")
			.replace(/^-|-$/g, ""),
	}));

export const postSearch = z.object({
	post: postId.optional().catch(undefined),
});
export const feedPage = z.object({
	postId: postId.optional(),
	organizationId: workspaceId,
	channelId: channelId.nullable(),
	before: postId.nullable(),
});
export const maxBodyLength = 5000;
export const newPost = z.object({
	organizationId: workspaceId,
	body: z.string().trim().min(1).max(maxBodyLength),
	target: z.discriminatedUnion("kind", [
		z.object({ kind: z.literal("channel"), channelId }),
		z.object({ kind: z.literal("reply"), parentId: postId }),
	]),
});
export type PostTarget = z.infer<typeof newPost>["target"];
export const reactionChange = z.object({
	organizationId: workspaceId,
	postId,
	emoji,
	active: z.boolean(),
});
