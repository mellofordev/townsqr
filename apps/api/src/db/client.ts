import { drizzle } from "drizzle-orm/d1";
import type { AppEnv } from "#/core/env.ts";
import * as core from "#/db/schema/core.ts";

export function getCoreDb(env: AppEnv) {
	if (!env.CORE_DB) throw new Error("Missing CORE_DB binding");
	return drizzle(env.CORE_DB, { schema: core });
}

export type CoreDatabase = ReturnType<typeof getCoreDb>;
