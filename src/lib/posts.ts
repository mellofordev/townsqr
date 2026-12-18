import type { PostId } from "#/types/model.ts";
import {
	type Conversation,
	type Post,
	postRow,
	type TownStatus,
} from "#/types/posts.ts";
import type { TownSnapshot } from "#/types/realtime.ts";

export function townStatusFor(
	counts: TownSnapshot | null,
	id: number,
): TownStatus {
	if (!counts) return { status: "unavailable" };
	const count = counts[id];
	return count ? { status: "live", count } : { status: "ended" };
}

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
	const rows = postRow.array().parse(messages);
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
