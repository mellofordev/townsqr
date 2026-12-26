import type { PostId } from "@townsqr/contract/model";
import type { TownSummary } from "@townsqr/contract/posts";
import { and, eq, inArray, isNull } from "drizzle-orm";
import { post, type TownPerson, townSession } from "#/db/schema/workspace.ts";
import type { WorkspaceDb } from "#/engine/storage.ts";

export function joinedTown(
	db: WorkspaceDb,
	postId: PostId,
	person: TownPerson,
) {
	const row = db
		.select({ people: townSession.people })
		.from(townSession)
		.where(eq(townSession.postId, postId))
		.get();
	const others = (row?.people ?? []).filter(
		(item) => item.memberId !== person.memberId,
	);
	const people = [...others, person];
	db.insert(townSession)
		.values({ postId, people })
		.onConflictDoUpdate({
			target: townSession.postId,
			set: { people, endedAt: null },
		})
		.run();
}

function summarize(
	row: { people: TownPerson[]; endedAt: number | null },
	startedAt: Date,
): TownSummary | undefined {
	if (row.endedAt === null) return undefined;
	return {
		duration: Math.max(0, row.endedAt - startedAt.getTime()),
		people: row.people,
	};
}

export function endedTown(db: WorkspaceDb, postId: PostId) {
	const row = db
		.update(townSession)
		.set({ endedAt: Date.now() })
		.where(and(eq(townSession.postId, postId), isNull(townSession.endedAt)))
		.returning()
		.get();
	const started = db
		.select({ createdAt: post.createdAt })
		.from(post)
		.where(eq(post.id, postId))
		.get();
	return row && started ? summarize(row, started.createdAt) : undefined;
}

export function townSummaries(
	db: WorkspaceDb,
	towns: readonly { id: PostId; createdAt: Date }[],
) {
	const summaries = new Map<PostId, TownSummary>();
	if (!towns.length) return summaries;
	const started = new Map(towns.map((town) => [town.id, town.createdAt]));
	const rows = db
		.select()
		.from(townSession)
		.where(inArray(townSession.postId, [...started.keys()]))
		.all();
	for (const row of rows) {
		const startedAt = started.get(row.postId);
		const summary = startedAt && summarize(row, startedAt);
		if (summary) summaries.set(row.postId, summary);
	}
	return summaries;
}
