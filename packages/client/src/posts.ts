import type { PostId } from "@townsqr/contract/model";
import type { Conversation, Post } from "@townsqr/contract/posts";

function countReplies(entry: Conversation): number {
	entry.commentCount = entry.replies.reduce(
		(total, reply) => total + countReplies(reply) + Number(reply.body !== null),
		0,
	);
	return entry.commentCount;
}

// Group a page of posts into threads, newest thread first. Replies keep their
// chronological order, and deleted placeholders don't count as comments.
export function conversations(posts: Post[]) {
	const sorted = [...posts].sort((a, b) => (a.id < b.id ? -1 : 1));
	const entries = new Map<PostId, Conversation>(
		sorted.map((post) => [post.id, { ...post, replies: [], commentCount: 0 }]),
	);
	const roots: Conversation[] = [];
	for (const entry of entries.values()) {
		if (entry.parentId === null) roots.push(entry);
		else entries.get(entry.parentId)?.replies.push(entry);
	}
	for (const root of roots) countReplies(root);
	return roots.reverse();
}
