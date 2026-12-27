import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";
import { user } from "./auth.ts";
import { timestamp, timestampNow } from "./timestamps.ts";

export const userPresence = sqliteTable("user_presence", {
	userId: text("user_id")
		.primaryKey()
		.references(() => user.id, { onDelete: "cascade" }),
	away: integer("away", { mode: "boolean" }).notNull().default(false),
	statusEmoji: text("status_emoji"),
	statusText: text("status_text"),
	statusClearAt: timestamp("status_clear_at"),
	updatedAt: timestampNow("updated_at"),
});
