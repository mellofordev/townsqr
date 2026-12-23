import { readdirSync, readFileSync } from "node:fs";
import { createRouterClient } from "@orpc/server";
import type { ChannelId, WorkspaceId } from "@townsqr/contract/model";
import { Miniflare } from "miniflare";
import { afterEach, beforeEach, expect, vi } from "vitest";
import type { AppEnv } from "#/core/env.ts";
import { router } from "#/router.ts";

export let env: AppEnv & { WORKSPACE_DB_001: AppEnv["CORE_DB"] };

export function itemAt<T>(items: readonly T[], index = 0): T {
	const item = items[index];
	expect.assert(
		item !== undefined,
		`Expected item ${index} in array of length ${items.length}`,
	);
	return item;
}
export const client = { cookie: "" };
// Work handed to waitUntil, such as auth emails. Await it before asserting.
export const background: Promise<unknown>[] = [];
vi.mock("cloudflare:workers", () => ({
	get env() {
		return env;
	},
	waitUntil: (promise: Promise<unknown>) => background.push(promise),
}));
// The real router, validators and middleware without the HTTP transport.
export const api = createRouterClient(router, {
	context: () => ({ headers: new Headers({ cookie: client.cookie }) }),
});

const bindings = ["CORE_DB", "WORKSPACE_DB_001", "WORKSPACE_DB_002"] as const;
export let mf: Miniflare;
beforeEach(async () => {
	vi.resetModules();
	client.cookie = "";
	background.length = 0;
	// Email delivery is skipped unless a test supplies the binding.
	vi.spyOn(console, "info").mockImplementation(() => {});
	mf = new Miniflare({
		cf: false,
		modules: true,
		script: "export default { fetch() { return new Response() } }",
		d1Databases: [...bindings],
		r2Buckets: ["ATTACHMENTS"],
	});
	env = {
		BETTER_AUTH_SECRET: crypto.randomUUID(),
		ATTACHMENTS: (await mf.getR2Bucket(
			"ATTACHMENTS",
		)) as unknown as AppEnv["ATTACHMENTS"],
		BETTER_AUTH_URL: "http://localhost:3000",
		CORE_DB: await mf.getD1Database("CORE_DB"),
		WORKSPACE_DB_001: await mf.getD1Database("WORKSPACE_DB_001"),
		WORKSPACE_DB_002: await mf.getD1Database("WORKSPACE_DB_002"),
	};
	for (const key of bindings) {
		const db = env[key];
		expect.assert(db);
		const folder = new URL(
			key === "CORE_DB"
				? "../../drizzle/d1/core/"
				: "../../drizzle/d1/workspace/",
			import.meta.url,
		);
		for (const file of readdirSync(folder)
			.filter((f) => f.endsWith(".sql"))
			.sort()) {
			const statements = readFileSync(new URL(file, folder), "utf8").split(
				"--> statement-breakpoint",
			);
			await db.batch(
				statements
					.filter((sql) => sql.trim())
					.map((sql) => db.prepare(sql.trim())),
			);
		}
	}
});
afterEach(async () => {
	await mf.dispose();
	vi.unstubAllEnvs();
	vi.restoreAllMocks();
});

export async function login(name: string, action = "sign-up") {
	const { auth } = await import("#/modules/auth/auth.ts");
	const response = await auth.handler(
		new Request(`http://localhost:3000/api/auth/${action}/email`, {
			method: "POST",
			headers: {
				"Content-Type": "application/json",
				Origin: "http://localhost:3000",
			},
			body: JSON.stringify({
				name,
				email: `${name}@example.com`,
				password: "example-passphrase",
			}),
		}),
	);
	expect(response.status, await response.text()).toBe(200);
	client.cookie = response.headers
		.getSetCookie()
		.map((cookie) => cookie.split(";")[0])
		.join("; ");
	expect(client.cookie).toBeTruthy();
	return client.cookie;
}

export function setup(name: string) {
	return api.workspaces.create({ name });
}

// The workspace the signed-in user lands on at "/".
export async function summary() {
	const { defaultSlug } = await api.workspaces.list();
	return defaultSlug ? api.workspaces.get({ slug: defaultSlug }) : null;
}

// Media routes read the session cookie from the request itself.
export function request(url: string, init: RequestInit = {}) {
	const headers = new Headers(init.headers);
	if (client.cookie) headers.set("cookie", client.cookie);
	return new Request(new URL(url, "http://localhost:3000"), {
		...init,
		headers,
	});
}

export async function socketRequest(
	cookie: string,
	organizationId: WorkspaceId,
	channelId: ChannelId | null = null,
) {
	const saved = client.cookie;
	client.cookie = cookie;
	try {
		const { ticket } = await api.realtime.ticket({ organizationId, channelId });
		return new Request(
			`http://localhost:3000/api/realtime?ticket=${encodeURIComponent(ticket)}`,
			{ headers: { Upgrade: "websocket" } },
		);
	} finally {
		client.cookie = saved;
	}
}
