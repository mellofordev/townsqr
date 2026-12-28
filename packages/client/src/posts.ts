import type { PostId } from "@townsqr/contract/model";
import type { Conversation, Post } from "@townsqr/contract/posts";

type Thread = { posts: Post[]; root: Conversation };

const groupedPages = new WeakMap<Post[], Conversation[]>();
const threads = new WeakMap<Post, Thread>();

function countReplies(entry: Conversation): number {
	entry.commentCount = entry.replies.reduce(
		(total, reply) => total + countReplies(reply) + Number(reply.body !== null),
		0,
	);
	return entry.commentCount;
}

// A thread whose posts haven't changed keeps its identity, so a change to one
// post re-renders only the thread it belongs to.
function reuseThread(posts: Post[], root: Conversation) {
	const [first] = posts;
	if (!first) return root;
	const known = threads.get(first);
	if (
		known?.posts.length === posts.length &&
		known.posts.every((post, index) => post === posts[index])
	)
		return known.root;
	countReplies(root);
	threads.set(first, { posts, root });
	return root;
}

// Group a page of posts into threads, newest thread first. Replies keep their
// chronological order, and deleted placeholders don't count as comments.
export function conversations(posts: Post[]) {
	const known = groupedPages.get(posts);
	if (known) return known;
	const sorted = [...posts].sort((a, b) => (a.id < b.id ? -1 : 1));
	const entries = new Map<PostId, Conversation>(
		sorted.map((post) => [post.id, { ...post, replies: [], commentCount: 0 }]),
	);
	const members = new Map<PostId, Post[]>();
	const roots: Conversation[] = [];
	for (const post of sorted) {
		const entry = entries.get(post.id);
		if (!entry) continue;
		if (post.parentId === null) {
			roots.push(entry);
			members.set(post.id, [post]);
			continue;
		}
		entries.get(post.parentId)?.replies.push(entry);
		const thread = members.get(post.parentId);
		if (!thread) continue;
		thread.push(post);
		members.set(post.id, thread);
	}
	const grouped = roots
		.map((root) => reuseThread(members.get(root.id) ?? [], root))
		.reverse();
	groupedPages.set(posts, grouped);
	return grouped;
}
