import { lte, sql } from "drizzle-orm";
import { type ScheduledTask, schedule } from "#/db/schema/workspace.ts";
import type { WorkspaceDb } from "./storage.ts";

// Keeps the earlier time when the task is already scheduled.
export function wake(db: WorkspaceDb, task: ScheduledTask, at: number) {
	db.insert(schedule)
		.values({ task, dueAt: at })
		.onConflictDoUpdate({
			target: schedule.task,
			set: { dueAt: sql`min(${schedule.dueAt}, excluded.due_at)` },
		})
		.run();
}

export function takeDue(db: WorkspaceDb, now: number) {
	return db
		.delete(schedule)
		.where(lte(schedule.dueAt, now))
		.returning({ task: schedule.task })
		.all()
		.map((row) => row.task);
}

export function nextTask(db: WorkspaceDb) {
	return (
		db
			.select({ at: sql<number | null>`min(${schedule.dueAt})` })
			.from(schedule)
			.get()?.at ?? null
	);
}
