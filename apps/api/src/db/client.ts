import { is, SQL } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import { SQLiteAsyncDialect } from "drizzle-orm/sqlite-core";
import type { AppEnv } from "#/core/env.ts";
import { appError } from "#/core/errors.ts";
import { isWorkspaceBinding } from "#/db/bindings.ts";
import * as core from "#/db/schema/core.ts";
import * as workspace from "#/db/schema/workspace.ts";

export function getCoreDb(env: AppEnv) {
	if (!env.CORE_DB) throw new Error("Missing CORE_DB binding");
	return drizzle(env.CORE_DB, { schema: core });
}

export type CoreDatabase = ReturnType<typeof getCoreDb>;

export function workspaceBindings(env: AppEnv) {
	return Object.keys(env)
		.filter(isWorkspaceBinding)
		.filter((key) => typeof env[key]?.prepare === "function")
		.sort();
}

export function bindWorkspace(env: AppEnv, key: string) {
	if (!isWorkspaceBinding(key) || typeof env[key]?.prepare !== "function") {
		throw appError(
			"WORKSPACE_UNAVAILABLE",
			503,
			"Workspace database is unavailable.",
		);
	}
	return drizzle(env[key], { schema: workspace });
}

export type WorkspaceDb = ReturnType<typeof bindWorkspace>;

const dialect = new SQLiteAsyncDialect();

// Drizzle cannot batch raw SQL with parameters on D1, so batches that mix raw
// and built queries go straight to the D1 client.
export function statement(
	db: WorkspaceDb,
	query: SQL | { toSQL(): { sql: string; params: unknown[] } },
) {
	const built = is(query, SQL) ? dialect.sqlToQuery(query) : query.toSQL();
	return db.$client.prepare(built.sql).bind(...built.params);
}

export async function getWorkspaceDb(
	env: AppEnv,
	placement: Pick<core.Organization, "id" | "databaseBinding">,
) {
	const db = bindWorkspace(env, placement.databaseBinding);
	const [identity] = await db.select().from(workspace.workspaceIdentity);
	if (identity?.organizationId !== placement.id) {
		throw appError(
			"WORKSPACE_UNAVAILABLE",
			503,
			"Workspace database assignment could not be verified.",
		);
	}
	return db;
}
