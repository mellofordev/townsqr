import { env } from "cloudflare:workers";
import type {
	D1Database,
	DurableObjectNamespace,
	EmailSendResult,
	Queue,
	R2Bucket,
	Vectorize,
} from "@cloudflare/workers-types";
import type { WorkspaceBinding } from "#/db/bindings.ts";
import type { Email } from "#/modules/email/send.ts";
import type { IngestMessage } from "#/modules/ontology/queue.ts";

export interface AiBinding {
	run(model: string, input: Record<string, unknown>): Promise<unknown>;
}

// The pinned Workers types only declare the raw MIME overload of send().
export interface EmailBinding {
	send(
		message: Email & { from: string | { name: string; email: string } },
	): Promise<EmailSendResult>;
}

export interface AppEnv {
	BETTER_AUTH_SECRET?: string;
	BETTER_AUTH_URL?: string;
	CORE_DB: D1Database;
	ATTACHMENTS?: R2Bucket;
	WORKSPACE_ROOMS?: DurableObjectNamespace;
	AI?: AiBinding;
	KNOWLEDGE_INDEX?: Vectorize;
	KNOWLEDGE_QUEUE?: Queue<IngestMessage>;
	TURN_KEY_ID?: string;
	TURN_KEY_API_TOKEN?: string;
	[key: WorkspaceBinding]: D1Database;
	GOOGLE_CLIENT_ID?: string;
	GOOGLE_CLIENT_SECRET?: string;
	EMAIL?: EmailBinding;
	EMAIL_FROM?: string;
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
