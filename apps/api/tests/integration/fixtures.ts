import { readdirSync, readFileSync } from "node:fs";
import { createRouterClient } from "@orpc/server";
import type { ChannelId, WorkspaceId } from "@townsqr/contract/model";
import { type ServerEvent, serverEvent } from "@townsqr/contract/sync";
import { Miniflare } from "miniflare";
import { afterEach, beforeEach, expect, vi } from "vitest";
import type { AppEnv } from "#/core/env.ts";
import { router } from "#/router.ts";
import {
	memoryWorkspaces,
	tenantDatabase,
	type Workspaces,
} from "./workspaces.ts";

export let env: AppEnv;
export let workspaces: Workspaces;

// The D1-style statement API over one workspace's own tables. Without an ID
// it opens the first workspace the test created.
export function workspaceDb(id?: string) {
	return tenantDatabase(workspaces.exec(id));
}

// For tests that need real sockets: moves workspace objects into workerd.
export async function enableRoom() {
	const { hostWorkspaces } = await import("./room-worker.ts");
	workspaces = await hostWorkspaces(mf, env);
	env.WORKSPACES = workspaces.namespace;
}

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
	DurableObject: class {
		constructor(
			protected ctx: unknown,
			protected env: unknown,
		) {}
	},
}));
vi.stubGlobal(
	"WebSocketRequestResponsePair",
	class {
		constructor(
			readonly request: string,
			readonly response: string,
		) {}
	},
);
// The real router, validators and middleware without the HTTP transport.
export const api = createRouterClient(router, {
	context: () => ({ headers: new Headers({ cookie: client.cookie }) }),
});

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
		d1Databases: ["CORE_DB"],
		r2Buckets: ["ATTACHMENTS"],
	});
	env = {
		BETTER_AUTH_SECRET: crypto.randomUUID(),
		ATTACHMENTS: (await mf.getR2Bucket(
			"ATTACHMENTS",
		)) as unknown as AppEnv["ATTACHMENTS"],
		BETTER_AUTH_URL: "http://localhost:3000",
		CORE_DB: await mf.getD1Database("CORE_DB"),
	};
	workspaces = await memoryWorkspaces(env, background);
	env.WORKSPACES = workspaces.namespace;
	const db = env.CORE_DB;
	const folder = new URL("../../drizzle/core/", import.meta.url);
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

// A workspace socket after its hello. Without a position it receives only
// changes made after it connected.
export async function watchWorkspace(
	cookie: string,
	organizationId: WorkspaceId,
	hello: { since?: number | null; channelId?: ChannelId | null } = {},
) {
	const { upgrade } = await import("#/modules/realtime/gateway.ts");
	const response = await upgrade(
		await socketRequest(cookie, organizationId),
		env,
	);
	expect(response.status).toBe(101);
	const ws = (response as import("miniflare").Response).webSocket;
	expect.assert(ws);
	const events: ServerEvent[] = [];
	const closed = vi.fn();
	ws.addEventListener("close", (event) => closed(event.code));
	ws.addEventListener("message", (event) =>
		events.push(serverEvent.parse(JSON.parse(String(event.data)))),
	);
	ws.accept();
	const send = (payload: object) => ws.send(JSON.stringify(payload));
	send({
		type: "hello",
		since: hello.since ?? null,
		channelId: hello.channelId ?? null,
	});
	const answer = await vi.waitFor(() => {
		const found = events.find(
			(event) => event.type === "reset" || event.type === "changes",
		);
		expect.assert(found?.type === "reset" || found?.type === "changes");
		return found;
	});
	// Analysis finishes on its own schedule, so its notice is checked apart.
	const changes = () =>
		events.flatMap((event) =>
			event.type === "change" && event.change.kind !== "ontology.changed"
				? [event.change]
				: [],
		);
	const analyzed = () =>
		events.some(
			(event) =>
				event.type === "change" && event.change.kind === "ontology.changed",
		);
	const seq = () =>
		events.reduce(
			(last, event) =>
				event.type === "change" ||
				event.type === "changes" ||
				event.type === "reset"
					? Math.max(last, event.seq)
					: last,
			0,
		);
	return { ws, events, send, closed, changes, analyzed, answer, seq };
}
