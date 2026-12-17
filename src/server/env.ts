import { env } from "cloudflare:workers";
import type { D1Database } from "@cloudflare/workers-types";
import type { WorkspaceBinding } from "#/db/bindings.ts";

export interface AppEnv {
	BETTER_AUTH_SECRET?: string;
	BETTER_AUTH_URL?: string;
	CORE_DB: D1Database;
	[key: WorkspaceBinding]: D1Database;
	EMAIL_FROM?: string;
	EMAIL_REPLY_TO?: string;
	GOOGLE_CLIENT_ID?: string;
	GOOGLE_CLIENT_SECRET?: string;
	MEDIA_BUCKET?: unknown;
	CHAT_ROOM?: unknown;
	RESEND_API_KEY?: string;
	TOWNSQR_EMAIL_ENABLED?: string;
	TOWNSQR_EMAIL_FROM?: string;
	TOWNSQR_EMAIL_REPLY_TO?: string;
}

export function getEnv(): AppEnv {
	return env;
}

export function getEnvValue(name: keyof AppEnv) {
	const workerValue = getEnv()[name];

	if (typeof workerValue === "string" && workerValue.trim()) {
		return workerValue.trim();
	}

	const processValue = process.env[name];

	return typeof processValue === "string" && processValue.trim()
		? processValue.trim()
		: undefined;
}
