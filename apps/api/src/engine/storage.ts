import type {
	DurableObjectStorage,
	SqlStorageValue,
} from "@cloudflare/workers-types";
import { is, SQL } from "drizzle-orm";
import { drizzle } from "drizzle-orm/durable-sqlite";
import { SQLiteSyncDialect } from "drizzle-orm/sqlite-core";
import * as schema from "#/db/schema/workspace.ts";

const migrations = import.meta.glob<string>("../../drizzle/workspace/*.sql", {
	query: "?raw",
	import: "default",
	eager: true,
});

// D1 accepted booleans as parameters. Durable Object SQLite does not.
function bindable(value: unknown) {
	return typeof value === "boolean" ? Number(value) : value;
}

function client(storage: DurableObjectStorage) {
	return {
		sql: {
			exec: (query: string, ...params: unknown[]) =>
				storage.sql.exec(query, ...params.map(bindable)),
		},
		transactionSync: <T>(run: () => T) => storage.transactionSync(run),
	} as unknown as DurableObjectStorage;
}

function migrate(storage: DurableObjectStorage) {
	storage.sql.exec(
		"CREATE TABLE IF NOT EXISTS _migrations (name TEXT PRIMARY KEY NOT NULL)",
	);
	const applied = new Set(
		storage.sql
			.exec<{ name: string }>("SELECT name FROM _migrations")
			.toArray()
			.map((row) => row.name),
	);
	for (const [path, text] of Object.entries(migrations).sort(([a], [b]) =>
		a.localeCompare(b),
	)) {
		const name = path.slice(path.lastIndexOf("/") + 1);
		if (applied.has(name)) continue;
		storage.transactionSync(() => {
			for (const statement of text.split("--> statement-breakpoint"))
				if (statement.trim()) storage.sql.exec(statement);
			storage.sql.exec("INSERT INTO _migrations (name) VALUES (?)", name);
		});
	}
}

export function openStorage(storage: DurableObjectStorage) {
	migrate(storage);
	return drizzle(client(storage), { schema });
}

export type WorkspaceDb = ReturnType<typeof openStorage>;

const dialect = new SQLiteSyncDialect();
type Statement = SQL | { toSQL(): { sql: string; params: unknown[] } };

// Runs raw and built statements in one transaction. Each result is the list of
// rows the statement returned, with SQL column names.
export function runAll(db: WorkspaceDb, statements: readonly Statement[]) {
	return db.$client.transactionSync(() =>
		statements.map((query) => {
			const built = is(query, SQL) ? dialect.sqlToQuery(query) : query.toSQL();
			return db.$client.sql
				.exec<Record<string, SqlStorageValue>>(built.sql, ...built.params)
				.toArray();
		}),
	);
}
