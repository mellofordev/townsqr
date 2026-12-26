import type { PostId } from "@townsqr/contract/model";
import {
	emoji as emojiSchema,
	type Post,
	type TownStatus,
	type TownSummary,
} from "@townsqr/contract/posts";
import type { TownSnapshot } from "@townsqr/contract/realtime";

export function townStatusFor(
	counts: TownSnapshot | null,
	id: PostId,
	summary?: TownSummary,
): TownStatus {
	if (!counts) return { status: "unavailable" };
	const count = counts[id];
	if (count) return { status: "live", count };
	return summary ? { status: "ended", summary } : { status: "ended" };
}

type Row = Omit<Post, "reactions"> & {
	emoji: string | null;
	count: number;
	mine: boolean;
};

// The feed query returns one row per post and reaction.
export function collectPosts(rows: Row[]) {
	const posts = new Map<PostId, Post>();
	for (const { emoji, mine, count, ...message } of rows) {
		let entry = posts.get(message.id);
		if (!entry) {
			entry = { ...message, reactions: [] };
			posts.set(message.id, entry);
		}
		if (emoji)
			entry.reactions.push({ emoji: emojiSchema.parse(emoji), count, mine });
	}
	return Array.from(posts.values());
}
