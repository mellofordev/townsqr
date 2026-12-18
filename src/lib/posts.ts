import { z } from "zod";
import { attachment } from "#/lib/attachments.ts";
import {
	channelId,
	type Emoji,
	emoji,
	mention,
	type PostId,
	postId,
} from "#/lib/model.ts";
import { liveTown, type TownSnapshot } from "#/lib/realtime.ts";

const townStatus = z.discriminatedUnion("status", [
	z.object({ status: z.literal("unavailable") }),
	z.object({ status: z.literal("ended") }),
	z.object({ status: z.literal("live"), count: liveTown.shape.count }),
]);
export type TownStatus = z.infer<typeof townStatus>;

export function townStatusFor(
	counts: TownSnapshot | null,
	id: number,
): TownStatus {
	if (!counts) return { status: "unavailable" };
	const count = counts[id];
	return count ? { status: "live", count } : { status: "ended" };
}

const row = z.object({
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

type Row = z.infer<typeof row>;
export type Post = Omit<Row, "emoji" | "mine" | "count"> & {
	reactions: (Pick<Row, "count" | "mine"> & { emoji: Emoji })[];
};

export type Conversation = Post & {
	replies: Conversation[];
	commentCount: number;
};

// The database assigns increasing IDs, so a parent always precedes its children.
export function conversations(posts: Post[]) {
	const entries = new Map<PostId, Conversation>();
	const roots: Conversation[] = [];
	for (const post of posts) {
		const entry = { ...post, replies: [], commentCount: 0 };
		entries.set(post.id, entry);
		if (post.parentId === null) roots.push(entry);
		else entries.get(post.parentId)?.replies.push(entry);
	}
	// Count replies from the leaves up, excluding deleted placeholders.
	for (const child of Array.from(entries.values()).reverse()) {
		if (child.parentId === null) continue;
		const parent = entries.get(child.parentId);
		if (parent)
			parent.commentCount += child.commentCount + Number(child.body !== null);
	}
	return roots.reverse();
}

export function collectPosts(messages: unknown) {
	const rows = row.array().parse(messages);
	const posts = new Map<PostId, Post>();
	for (const { emoji, mine, count, ...message } of rows) {
		let entry = posts.get(message.id);
		if (!entry) {
			entry = { ...message, reactions: [] };
			posts.set(message.id, entry);
		}
		if (emoji) entry.reactions.push({ emoji, count, mine });
	}
	return Array.from(posts.values());
}
