import { z } from "zod";
import type { findPeople } from "#/functions/feed.ts";
import { attachment } from "#/types/attachments.ts";
import {
	channelId,
	channelTarget,
	maxBodyLength,
	memberId,
	postId,
	workspaceId,
	workspaceTarget,
} from "#/types/model.ts";
import { liveTown } from "#/types/realtime.ts";

export const reactions = ["👍", "❤️", "😂", "🎉", "👏", "👀"] as const;
export const emoji = z.enum(reactions);
export type Emoji = z.infer<typeof emoji>;

export const postSearch = z.object({
	post: postId.optional().catch(undefined),
});
export const feedPage = z.object({
	postId: postId.optional(),
	organizationId: workspaceId,
	channelId: channelId.nullable(),
	before: postId.nullable(),
});
export const mention = z.object({
	memberId,
	name: z.string().min(1).max(128),
});
export type MentionCandidate = Awaited<ReturnType<typeof findPeople>>[number];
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

export const mentionSearch = channelTarget.extend({
	term: z.string().max(128),
});
export const postTarget = workspaceTarget.extend({ postId });

const townStatus = z.discriminatedUnion("status", [
	z.object({ status: z.literal("unavailable") }),
	z.object({ status: z.literal("ended") }),
	z.object({ status: z.literal("live"), count: liveTown.shape.count }),
]);
export type TownStatus = z.infer<typeof townStatus>;

export const postRow = z.object({
	id: postId,
	channelId,
	parentId: postId.nullable(),
	body: z.string().nullable(),
	town: townStatus.optional(),
	attachments: attachment.array(),
	mentions: mention.array(),
	canDelete: z.boolean(),
	authorName: z.string(),
	authorImage: z.string().optional(),
	createdAt: z.date(),
	emoji: emoji.nullable(),
	count: z.int().nonnegative(),
	mine: z.boolean(),
});

type Row = z.infer<typeof postRow>;
export type Post = Omit<Row, "emoji" | "mine" | "count"> & {
	reactions: (Pick<Row, "count" | "mine"> & { emoji: Emoji })[];
};

export type Conversation = Post & {
	replies: Conversation[];
	commentCount: number;
};

export type FeedDisplay = {
	groupByDay: boolean;
};
