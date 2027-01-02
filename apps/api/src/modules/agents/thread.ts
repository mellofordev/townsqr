import { refOf } from "@townsqr/contract/agent-tools";
import type { PostId } from "@townsqr/contract/model";
import { and, desc, eq, gt, lt, ne, or } from "drizzle-orm";
import { post } from "#/db/schema/workspace.ts";
import type { WorkspaceDb } from "#/engine/storage.ts";

export const maxHistory = 40;
const maxHistoryLength = 24_000;

// To the minute, which is enough to tell what came first.
export const when = (at: number | Date) =>
	new Date(at).toISOString().slice(0, 16).replace("T", " ");

// The newest messages that fit, returned oldest first.
export function fitting<T extends { body: string }>(newestFirst: readonly T[]) {
	const kept: T[] = [];
	let length = 0;
	for (const message of newestFirst.slice(0, maxHistory)) {
		length += message.body.length;
		if (length > maxHistoryLength && kept.length) break;
		kept.unshift(message);
	}
	return kept;
}

// One part of a thread. "earlier" says that older messages remain, back to
// the start or to the message the caller already knows.
export function threadPart(
	db: WorkspaceDb,
	rootId: PostId,
	{ before, after }: { before?: PostId | null; after?: PostId | null },
) {
	const rows = db
		.select({
			id: post.id,
			author: post.authorName,
			body: post.body,
			createdAt: post.createdAt,
		})
		.from(post)
		.where(
			and(
				or(eq(post.id, rootId), eq(post.rootId, rootId)),
				ne(post.authorId, ""),
				before ? lt(post.id, before) : undefined,
				after ? gt(post.id, after) : undefined,
			),
		)
		.orderBy(desc(post.id))
		.limit(maxHistory + 1)
		.all();
	const kept = fitting(rows);
	return {
		messages: kept.map(({ id, author, body, createdAt }) => ({
			post: refOf(id),
			mark: refOf(id),
			at: when(createdAt),
			author,
			body,
		})),
		oldest: kept[0]?.id ?? null,
		earlier: kept.length < rows.length,
	};
}
