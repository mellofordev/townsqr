import { readdirSync, readFileSync } from "node:fs";
import { Miniflare } from "miniflare";
import { afterEach, beforeEach, expect, vi } from "vitest";
import { createWorkspace } from "#/functions/workspace.ts";
import type { AppEnv } from "#/server/env.ts";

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
vi.mock("cloudflare:workers", () => ({
	get env() {
		return env;
	},
}));
vi.mock("@tanstack/react-start/server", () => ({
	getRequest: () =>
		new Request("http://localhost:3000/", {
			headers: { cookie: client.cookie },
		}),
	setCookie: vi.fn(),
}));
// Invoke the real validators and server handlers without the TanStack HTTP transport.
vi.mock("@tanstack/react-start", () => ({
	createServerFn: () => ({
		validator(schema: { parse: (input: unknown) => unknown }) {
			return {
				handler:
					(fn: (options: { data: unknown }) => unknown) =>
					async ({ data }: { data: unknown }) =>
						fn({ data: schema.parse(data) }),
			};
		},
		handler: (fn: unknown) => fn,
	}),
}));

const bindings = ["CORE_DB", "WORKSPACE_DB_001", "WORKSPACE_DB_002"] as const;
export let mf: Miniflare;
beforeEach(async () => {
	vi.resetModules();
	client.cookie = "";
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
		const folder =
			key === "CORE_DB" ? "drizzle/d1/core" : "drizzle/d1/workspace";
		for (const file of readdirSync(folder)
			.filter((f) => f.endsWith(".sql"))
			.sort()) {
			const statements = readFileSync(`${folder}/${file}`, "utf8").split(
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
	const { auth } = await import("#/server/auth.ts");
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
	return createWorkspace({ data: { name } });
}
