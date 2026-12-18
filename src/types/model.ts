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
export const channelGrant = channelTarget.extend({
	memberId,
	granted: z.boolean(),
});
export const channelAccessInput = z.union([
	channelTarget.extend({ restricted: z.boolean() }),
	// Opening a channel clears grants. An empty list means admin-only.
	channelTarget.extend({ memberIds: z.array(memberId).nullable() }),
]);
export type ChannelGrant = z.input<typeof channelGrant>;
export type ChannelAccessInput = z.input<typeof channelAccessInput>;

export const reactions = ["👍", "❤️", "😂", "🎉", "👏", "👀"] as const;
export const emoji = z.enum(reactions);
export type Emoji = z.infer<typeof emoji>;

export const workspaceName = z.string().trim().min(2).max(80);
export const channelName = z
	.string()
	.trim()
	.min(2)
	.max(40)
	.regex(/[a-z0-9]/i)
	.transform((name) => name.replace(/\s+/g, " "));
export const newWorkspace = z.object({ name: workspaceName });
export const joinWorkspace = z.object({
	inviteCode: z
		.string()
		.trim()
		.toUpperCase()
		.regex(/^[A-Z0-9]{6,24}$/),
});
export const inviteSearch = joinWorkspace.partial().catch({});
export const newChannel = workspaceTarget
	.extend({ name: channelName })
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
export const maxBodyLength = 20_000;
export const mention = z.object({
	memberId,
	name: z.string().min(1).max(128),
});
export type Mention = z.infer<typeof mention>;
export const maxMentions = 50;

// A partial name or an email address must not tag a member.
export function matchesMention(text: string, at: number, name: string) {
	return (
		!/[\p{L}\p{N}_]/u.test(text[at - 1] ?? "") &&
		text.startsWith(name, at + 1) &&
		!/[\p{L}\p{N}_]/u.test(text[at + 1 + name.length] ?? "")
	);
}
export function includesMention(body: string, person: Mention) {
	let at = body.indexOf("@");
	while (at !== -1) {
		if (matchesMention(body, at, person.name)) return true;
		at = body.indexOf("@", at + 1);
	}
	return false;
}

export const draft = z.object({
	mentions: z.array(mention).max(maxMentions).optional(),
	organizationId: workspaceId,
	body: z.string().trim().max(maxBodyLength),
	target: z.discriminatedUnion("kind", [
		z.object({ kind: z.literal("channel"), channelId }),
		z.object({ kind: z.literal("reply"), parentId: postId }),
	]),
});
export const newPost = draft.extend({ body: draft.shape.body.min(1) });
export type PostTarget = z.infer<typeof newPost>["target"];
export const reactionChange = z.object({
	organizationId: workspaceId,
	postId,
	emoji,
	active: z.boolean(),
});
