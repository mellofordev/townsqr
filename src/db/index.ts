import { drizzle } from "drizzle-orm/d1";

import type { AppEnv } from "#/server/env.ts";
import { appError } from "#/server/errors.ts";
import { isWorkspaceBinding } from "./bindings.ts";
import * as workspace from "./schema/workspace.ts";
import * as core from "./schema.ts";

export function getCoreDb(env: AppEnv) {
	if (!env.CORE_DB) throw new Error("Missing CORE_DB binding");
	return drizzle(env.CORE_DB, { schema: core });
}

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

// All current bulk inserts have at most eight bound columns. D1 allows 100 per statement.
export function chunks<T>(values: T[], size = 10) {
	const batches: T[][] = [];
	for (let i = 0; i < values.length; i += size) {
		batches.push(values.slice(i, i + size));
	}
	return batches;
}
