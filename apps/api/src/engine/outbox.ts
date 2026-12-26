import type { NodeId } from "@townsqr/contract/ontology";
import { and, asc, gte, inArray, lte, sql } from "drizzle-orm";
import { outbox } from "#/db/schema/workspace.ts";
import type { WorkspaceDb } from "./storage.ts";

export type Effect = { kind: "ingest"; nodeIds: NodeId[] };

const batchSize = 50;
const maxAttempts = 8;

// Write in the same synchronous turn as the change it follows, so both
// commit together.
export function enqueue(db: WorkspaceDb, { kind, ...payload }: Effect) {
	db.insert(outbox).values({ kind, payload, availableAt: Date.now() }).run();
}

export function nextEffect(db: WorkspaceDb) {
	return (
		db
			.select({ at: sql<number | null>`min(${outbox.availableAt})` })
			.from(outbox)
			.get()?.at ?? null
	);
}

// Rows leave only after delivery succeeds. Failures back off exponentially
// and are dropped after the last attempt.
export async function drain(
	db: WorkspaceDb,
	deliver: (effects: Effect[]) => Promise<void>,
) {
	const rows = db
		.select()
		.from(outbox)
		.where(lte(outbox.availableAt, Date.now()))
		.orderBy(asc(outbox.id))
		.limit(batchSize)
		.all();
	if (!rows.length) return;
	const ids = inArray(
		outbox.id,
		rows.map((row) => row.id),
	);
	try {
		await deliver(
			rows.map((row) => ({
				kind: row.kind,
				...(row.payload as object),
			})) as Effect[],
		);
		db.delete(outbox).where(ids).run();
	} catch (error) {
		console.warn("Outbox delivery failed", error);
		db.transaction(() => {
			db.delete(outbox)
				.where(and(ids, gte(outbox.attempts, maxAttempts - 1)))
				.run();
			db.update(outbox)
				.set({
					attempts: sql`${outbox.attempts} + 1`,
					availableAt: sql`${Date.now()} + min(3600000, 10000 * (1 << ${outbox.attempts}))`,
				})
				.where(ids)
				.run();
		});
	}
}
