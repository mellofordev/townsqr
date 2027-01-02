import { z } from "zod";
import { agentKind } from "./agents.ts";
import { attachment, maxFiles } from "./attachments.ts";
import { emojiValue } from "./emoji.ts";
import {
	channelId,
	channelTarget,
	maxBodyLength,
	memberId,
	postId,
	workspaceTarget,
} from "./model.ts";
import { liveTown } from "./realtime.ts";

export const reactions = ["👍", "❤️", "😂", "🎉", "👏", "👀"] as const;
export const emoji = emojiValue;
export type Emoji = z.infer<typeof emoji>;
export const maxReactionKinds = 24;

export const feedPage = workspaceTarget.extend({
	channelId: channelId.nullable(),
	postId: postId.optional(),
	before: postId.nullable(),
});
export type FeedPage = z.infer<typeof feedPage>;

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

export const postTarget = z.discriminatedUnion("kind", [
	z.object({ kind: z.literal("channel"), channelId }),
	z.object({ kind: z.literal("reply"), parentId: postId }),
]);
export type PostTarget = z.infer<typeof postTarget>;

export const newPost = workspaceTarget
	.extend({
		target: postTarget,
		body: z.string().trim().max(maxBodyLength),
		mentions: z.array(mention).max(maxMentions).optional(),
		files: z.array(z.file()).max(maxFiles).optional(),
	})
	.refine(
		({ body, files }) => body.length > 0 || Boolean(files?.length),
		"Write a message or attach a file.",
	);
export type NewPost = z.input<typeof newPost>;

export const postEdit = workspaceTarget.extend({
	postId,
	body: z.string().trim().max(maxBodyLength),
	mentions: z.array(mention).max(maxMentions).optional(),
});

export const reactionTarget = workspaceTarget.extend({ postId, emoji });
export const reactionChange = reactionTarget.extend({ active: z.boolean() });
export const reactor = z.object({
	memberId,
	name: z.string(),
	image: z.string().optional(),
	agent: agentKind.optional(),
});
export type Reactor = z.infer<typeof reactor>;
export const mentionSearch = channelTarget.extend({
	term: z.string().max(128),
});
export const postRef = workspaceTarget.extend({ postId });

export const mentionCandidate = mention.extend({
	image: z.string().optional(),
	agent: agentKind.optional(),
});
export type MentionCandidate = z.infer<typeof mentionCandidate>;

export const townSummary = z.object({
	duration: z.int().nonnegative(),
	people: z
		.object({ memberId, name: z.string(), image: z.string().optional() })
		.array(),
});
export type TownSummary = z.infer<typeof townSummary>;

export const townStatus = z.discriminatedUnion("status", [
	z.object({ status: z.literal("unavailable") }),
	z.object({ status: z.literal("ended"), summary: townSummary.optional() }),
	z.object({ status: z.literal("live"), count: liveTown.shape.count }),
]);
export type TownStatus = z.infer<typeof townStatus>;

export const post = z.object({
	id: postId,
	channelId,
	parentId: postId.nullable(),
	// Null marks a deleted comment that still has replies.
	body: z.string().nullable(),
	town: townStatus.optional(),
	attachments: attachment.array(),
	mentions: mention.array(),
	isAuthor: z.boolean(),
	canDelete: z.boolean(),
	authorName: z.string(),
	authorImage: z.string().optional(),
	// Missing once the author has left the workspace.
	authorMemberId: memberId.optional(),
	authorAgent: agentKind.optional(),
	createdAt: z.date(),
	editedAt: z.date().optional(),
	reactions: z
		.object({ emoji, count: z.int().positive(), mine: z.boolean() })
		.array(),
});
export type Post = z.infer<typeof post>;
export type Conversation = Post & {
	replies: Conversation[];
	commentCount: number;
};

export const feed = z.object({
	posts: post.array(),
	before: postId.nullable(),
});
export type Feed = z.infer<typeof feed>;
