import { sql } from "drizzle-orm";
import { integer } from "drizzle-orm/sqlite-core";

export function timestamp(name: string) {
	return integer(name, { mode: "timestamp_ms" });
}

export function timestampNow(name: string) {
	return timestamp(name)
		.notNull()
		.default(sql`(cast(unixepoch('subsec') * 1000 as integer))`);
}
