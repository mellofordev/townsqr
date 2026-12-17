import { readdirSync, readFileSync } from "node:fs";
import { Miniflare } from "miniflare";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { getCoreDb, getWorkspaceDb } from "#/db/index.ts";
import { organization, organizationMember } from "#/db/schema.ts";
import { getAuthProviders } from "#/lib/auth-session.ts";
import { acceptOrganizationInvite } from "#/lib/invites.ts";
import {
	conversations,
	deletePost,
	getFeed,
	publish,
	setReaction,
} from "#/lib/feed.ts";
import {
	createChannel,
	deleteChannel,
	createWorkspace,
	getWorkspaceSummary,
	switchWorkspace,
} from "#/lib/workspace.ts";
import { createRequestContext } from "#/server/context.ts";
import type { AppEnv } from "#/server/env.ts";
import { provisionWorkspace } from "#/server/provision-workspace.ts";

let env: AppEnv;
const client = { cookie: "" };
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
let mf: Miniflare;
beforeEach(async () => {
	vi.resetModules();
	client.cookie = "";
	mf = new Miniflare({
		cf: false,
		modules: true,
		script: "export default { fetch() { return new Response() } }",
		d1Databases: [...bindings],
	});
	env = {
		BETTER_AUTH_SECRET: crypto.randomUUID(),
		BETTER_AUTH_URL: "http://localhost:3000",
		CORE_DB: await mf.getD1Database("CORE_DB"),
		WORKSPACE_DB_001: await mf.getD1Database("WORKSPACE_DB_001"),
		WORKSPACE_DB_002: await mf.getD1Database("WORKSPACE_DB_002"),
	};
	for (const key of bindings) {
		const db = env[key];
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

test("Google sign-in stays hidden without both OAuth credentials", async () => {
	vi.stubEnv("GOOGLE_CLIENT_ID", undefined);
	vi.stubEnv("GOOGLE_CLIENT_SECRET", undefined);
	expect(await getAuthProviders()).toEqual({ google: false });
	vi.resetModules();
	env.GOOGLE_CLIENT_ID = "test-client.apps.googleusercontent.com";
	env.GOOGLE_CLIENT_SECRET = "  ";
	expect(await getAuthProviders()).toEqual({ google: false });
});

test("configured Google sign-in exposes only availability and starts OAuth", async () => {
	env.GOOGLE_CLIENT_ID = "test-client.apps.googleusercontent.com";
	env.GOOGLE_CLIENT_SECRET = "test-client-secret";
	expect(await getAuthProviders()).toEqual({ google: true });
	const { auth } = await import("#/lib/auth.ts");
	const origin = "http://localhost:3000";
	const response = await auth.handler(
		new Request(`${origin}/api/auth/sign-in/social`, {
			method: "POST",
			headers: { "Content-Type": "application/json", Origin: origin },
			body: JSON.stringify({ provider: "google", callbackURL: "/" }),
		}),
	);
	expect(response.status).toBe(200);
	const location = response.headers.get("location");
	expect.assert(location);
	const url = new URL(location);
	expect(url.origin).toBe("https://accounts.google.com");
	expect(url.searchParams.get("client_id")).toBe(env.GOOGLE_CLIENT_ID);
	expect(url.searchParams.get("redirect_uri")).toBe(
		`${origin}/api/auth/callback/google`,
	);
	expect(location).not.toContain(env.GOOGLE_CLIENT_SECRET);
});

async function login(name: string, action = "sign-up") {
	const { auth } = await import("#/lib/auth.ts");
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

function setup(name: string) {
	return createWorkspace({ data: { name } });
}

test("workspace creation is idempotent, joins select a membership, and switching requires membership", async () => {
	await login("alice");
	const owner = await login("alice", "sign-in");
	const { organizationId: a } = await setup("Alice");
	expect((await setup("Alice")).organizationId).toBe(a);
	const workspace = await getWorkspaceSummary();
	expect.assert(workspace?.inviteCode);
	expect(workspace.user.email).toBe("alice@example.com");
	expect(workspace.channels.map((c) => c.slug)).toEqual(["general"]);
	expect(workspace).not.toHaveProperty("databaseBinding");
	const create = () =>
		createChannel({ data: { organizationId: a, name: "New Project" } });
	expect(await create()).toEqual({ slug: "new-project" });
	await expect(create()).rejects.toMatchObject({ status: 409 });
	await login("bob");
	const { organizationId: b } = await setup("Bob");
	await expect(
		switchWorkspace({ data: { organizationId: a } }),
	).rejects.toMatchObject({ status: 404 });
	await expect(create()).rejects.toMatchObject({ status: 404 });
	for (let i = 0; i < 2; i++)
		await acceptOrganizationInvite({
			data: { inviteCode: workspace.inviteCode },
		});
	const joined = await getWorkspaceSummary();
	expect(joined?.user.email).toBe("bob@example.com");
	expect(joined?.id).toBe(a);
	expect(joined?.inviteCode).toBeNull();
	expect(joined?.choices).toHaveLength(2);
	expect(joined?.channels.map((c) => c.slug)).toContain("new-project");
	await expect(create()).rejects.toMatchObject({ status: 403 });
	await switchWorkspace({ data: { organizationId: b } });
	expect((await getWorkspaceSummary())?.id).toBe(b);
	client.cookie = owner;
	const core = getCoreDb(env);
	const placements = await core.select().from(organization);
	expect(new Set(placements.map((p) => p.databaseBinding)).size).toBe(2);
	expect(await core.select().from(organizationMember)).toHaveLength(3);
	await expect(
		getWorkspaceDb(env, { id: a, databaseBinding: "WORKSPACE_DB_002" }),
	).rejects.toMatchObject({ status: 503 });
	await expect(
		getWorkspaceDb(env, { id: a, databaseBinding: "CORE_DB" }),
	).rejects.toMatchObject({ status: 503 });
	await expect(
		getWorkspaceDb(env, { id: a, databaseBinding: "WORKSPACE_DB_999" }),
	).rejects.toMatchObject({ status: 503 });
	await login("carol");
	await expect(setup("TEAMCC")).rejects.toMatchObject({ status: 503 });
});

test("a new Worker binding enables signup without changing existing assignments", async () => {
	const spare = env.WORKSPACE_DB_002;
	delete env.WORKSPACE_DB_002;
	await login("existing");
	const first = await setup("FULL01");
	await login("waiting");
	await expect(setup("FULL02")).rejects.toMatchObject({ status: 503 });

	env.WORKSPACE_DB_017 = spare;
	const second = await setup("FULL02");
	const rows = await getCoreDb(env)
		.select()
		.from(organization)
		.orderBy(organization.databaseBinding);
	expect(rows).toMatchObject([
		{ id: first.organizationId, databaseBinding: "WORKSPACE_DB_001" },
		{ id: second.organizationId, databaseBinding: "WORKSPACE_DB_017" },
	]);
});

test("concurrent creators cannot claim the same database", async () => {
	await login("first");
	const first = await createRequestContext();
	await login("second");
	const second = await createRequestContext();
	const results = await Promise.all(
		[first, second].map((ctx, index) =>
			provisionWorkspace(ctx, {
				name: `Workspace ${index}`,
			}),
		),
	);
	const [a, b] = results;
	expect(a.databaseBinding).not.toEqual(b.databaseBinding);
	await getWorkspaceDb(env, a);
	await getWorkspaceDb(env, b);
});

test("a retry after failed core activation reuses committed workspace data", async () => {
	await login("activation");
	await env.CORE_DB.prepare(
		"CREATE TRIGGER fail_activation BEFORE INSERT ON organization_member BEGIN SELECT RAISE(ABORT,'simulate failure'); END",
	).run();
	await expect(setup("Original")).rejects.toThrow();
	expect(await getWorkspaceSummary()).toBeNull();
	expect(await getCoreDb(env).select().from(organization)).toMatchObject([
		{ state: "provisioning" },
	]);
	await env.CORE_DB.prepare("DROP TRIGGER fail_activation").run();
	await setup("Duplicate");
	const summary = await getWorkspaceSummary();
	expect(summary?.name).toBe("Original");
	expect(summary?.channels).toMatchObject([{ name: "general" }]);
});

test("a failed tenant batch rolls back and can resume on the reserved binding", async () => {
	await login("recover");
	const db = env.WORKSPACE_DB_001;
	await db
		.prepare(
			"CREATE TRIGGER fail_setup BEFORE INSERT ON organization_channel BEGIN SELECT RAISE(ABORT,'simulate failure'); END",
		)
		.run();
	await expect(setup("RETRY1")).rejects.toThrow();
	expect(await getWorkspaceSummary()).toBeNull();
	expect(
		await db.prepare("SELECT count(*) AS n FROM workspace_identity").first("n"),
	).toBe(0);
	await db.prepare("DROP TRIGGER fail_setup").run();
	const { organizationId } = await setup("RETRY1");
	expect(await getCoreDb(env).select().from(organization)).toMatchObject([
		{
			id: organizationId,
			state: "active",
			databaseBinding: "WORKSPACE_DB_001",
		},
	]);
});

test("posts, nested replies and reactions are scoped to a workspace and shared by members", async () => {
	await login("alex");
	await setup("Studio");
	const studio = await getWorkspaceSummary();
	expect.assert(studio?.inviteCode);
	const organizationId = studio.id;
	const channelId = studio.channels[0].id;
	const feed = () =>
		getFeed({ data: { organizationId, channelId, before: null } });
	const root = await publish({
		data: {
			organizationId,
			target: { kind: "channel", channelId },
			body: "  First post ",
		},
	});
	const reply = (parentId: number) =>
		publish({
			data: {
				organizationId,
				target: { kind: "reply", parentId },
				body: "Comment",
			},
		});
	const react = (active: boolean) =>
		setReaction({
			data: { organizationId, postId: root, emoji: "👍", active },
		});
	await react(true);
	await react(true);
	await login("sam");
	await setup("Another team");
	await expect(feed()).rejects.toMatchObject({ status: 404 });
	await expect(reply(root)).rejects.toMatchObject({ status: 404 });
	await expect(react(true)).rejects.toMatchObject({ status: 404 });
	await acceptOrganizationInvite({ data: { inviteCode: studio.inviteCode } });
	expect((await feed()).posts[0]).toMatchObject({
		body: "First post",
		authorName: "alex",
		reactions: [{ emoji: "👍", mine: false, count: 1 }],
	});
	const comment = await reply(root);
	const nested = await reply(comment);
	const deeper = await reply(nested);
	await react(true);
	await setReaction({
		data: { organizationId, postId: nested, emoji: "🎉", active: true },
	});
	expect((await feed()).posts).toMatchObject([
		{
			id: root,
			parentId: null,
			reactions: [{ emoji: "👍", mine: true, count: 2 }],
		},
		{ id: comment, parentId: root, authorName: "sam" },
		{
			id: nested,
			parentId: comment,
			reactions: [{ emoji: "🎉", mine: true, count: 1 }],
		},
		{ id: deeper, parentId: nested, channelId },
	]);
	const [conversation] = conversations((await feed()).posts);
	expect(conversation.replies[0].replies[0].replies[0].id).toBe(deeper);
	expect(conversation.commentCount).toBe(3);
	await react(false);
	expect((await feed()).posts[0].reactions).toEqual([
		{ emoji: "👍", mine: false, count: 1 },
	]);
	await expect(reply(900)).rejects.toMatchObject({ status: 404 });
	await expect(
		publish({
			data: {
				organizationId,
				target: { kind: "channel", channelId: "missing" },
				body: "No",
			},
		}),
	).rejects.toMatchObject({ status: 404 });
	await expect(
		publish({
			data: {
				organizationId,
				target: { kind: "channel", channelId },
				body: "   ",
			},
		}),
	).rejects.toThrow();
	client.cookie = "";
	await expect(feed()).rejects.toMatchObject({ status: 401 });
});

test("older pages keep complete conversations and channel feeds exclude unrelated posts", async () => {
	await login("pat");
	const { organizationId } = await setup("Team");
	await createChannel({ data: { organizationId, name: "Support" } });
	const workspace = await getWorkspaceSummary();
	expect.assert(workspace);
	const [general, support] = workspace.channels;
	const post = (channelId: string) =>
		publish({
			data: {
				organizationId,
				target: { kind: "channel", channelId },
				body: "Update",
			},
		});
	const root = await post(support.id);
	for (let i = 0; i < 20; i++) await post(general.id);
	const reply = await publish({
		data: {
			organizationId,
			target: { kind: "reply", parentId: root },
			body: "Late reply",
		},
	});
	const page = await getFeed({
		data: { organizationId, channelId: null, before: null },
	});
	expect(page.posts).toHaveLength(20);
	expect(page.before).toBeTruthy();
	expect(page.posts.every((p) => p.channelId === general.id)).toBe(true);
	const older = await getFeed({
		data: { organizationId, channelId: null, before: page.before },
	});
	expect(older.posts.map((p) => p.id)).toEqual([root, reply]);
	expect(older.before).toBeNull();
	const filtered = await getFeed({
		data: { organizationId, channelId: support.id, before: null },
	});
	expect(filtered).toEqual(older);
	const detail = (postId: typeof root, channelId: string | null) =>
		getFeed({ data: { organizationId, postId, channelId, before: null } });
	expect(await detail(root, null)).toEqual(older);
	expect(await detail(root, support.id)).toEqual(older);
	expect((await detail(root, general.id)).posts).toEqual([]);
	expect((await detail(reply, null)).posts).toEqual([]);
});

test("deletion is author-only, preserving other replies until the last one is removed", async () => {
	const owner = await login("lee");
	const { organizationId } = await setup("Workshop");
	const workspace = await getWorkspaceSummary();
	expect.assert(workspace?.inviteCode);
	const channelId = workspace.channels[0].id;
	const feed = async () =>
		(await getFeed({ data: { organizationId, channelId, before: null } }))
			.posts;
	const write = (body: string, parentId?: number) =>
		publish({
			data: {
				organizationId,
				body,
				target: parentId
					? { kind: "reply", parentId }
					: { kind: "channel", channelId },
			},
		});
	const remove = (postId: number) =>
		deletePost({ data: { organizationId, postId } });
	const root = await write("Sensitive text");
	const other = await write("Other conversation");
	const member = await login("em");
	await expect(remove(root)).rejects.toMatchObject({ status: 404 });
	await acceptOrganizationInvite({
		data: { inviteCode: workspace.inviteCode },
	});
	const comment = await write("Comment", root);
	const nested = await write("Reply", comment);
	const sibling = await write("Sibling", root);
	const react = () =>
		setReaction({
			data: { organizationId, postId: root, emoji: "👍", active: true },
		});
	await react();
	await expect(remove(root)).rejects.toMatchObject({ status: 404 });
	expect((await feed())[0]).toMatchObject({
		canDelete: false,
		body: "Sensitive text",
		reactions: [{ count: 1 }],
	});
	client.cookie = owner;
	await expect(remove(comment)).rejects.toMatchObject({ status: 404 });
	expect((await feed())[0].canDelete).toBe(true);
	await remove(root);
	await expect(remove(root)).rejects.toMatchObject({ status: 404 });
	await expect(react()).rejects.toMatchObject({ status: 404 });
	await expect(write("Late comment", root)).rejects.toMatchObject({
		status: 404,
	});
	client.cookie = member;
	await remove(comment);
	expect(await feed()).toMatchObject([
		{ id: root, body: null, authorName: "", canDelete: false, reactions: [] },
		{ id: other },
		{ id: comment, body: null, canDelete: false },
		{ id: nested, body: "Reply", canDelete: true },
		{ id: sibling, body: "Sibling" },
	]);
	expect(
		conversations(await feed()).find((c) => c.id === root)?.commentCount,
	).toBe(2);
	await remove(nested);
	expect((await feed()).map((p) => p.id)).toEqual([root, other, sibling]);
	await remove(sibling);
	expect((await feed()).map((p) => p.id)).toEqual([other]);
});

test("only admins and owners can delete channels and deletion is scoped to one channel", async () => {
	const owner = await login("jules");
	const { organizationId } = await setup("Studio");
	await createChannel({ data: { organizationId, name: "Support" } });
	const workspace = await getWorkspaceSummary();
	expect.assert(workspace?.inviteCode);
	const [general, support] = workspace.channels;
	const remove = (channelId: string) =>
		deleteChannel({ data: { organizationId, channelId } });
	const post = (channelId: string) =>
		publish({
			data: {
				organizationId,
				target: { kind: "channel", channelId },
				body: "Question",
			},
		});
	const keep = await post(general.id);
	const root = await post(support.id);
	const member = await login("sam");
	await expect(remove(support.id)).rejects.toMatchObject({ status: 404 });
	await acceptOrganizationInvite({
		data: { inviteCode: workspace.inviteCode },
	});
	await expect(remove(support.id)).rejects.toMatchObject({ status: 403 });
	const comment = await publish({
		data: {
			organizationId,
			body: "Answer",
			target: { kind: "reply", parentId: root },
		},
	});
	await setReaction({
		data: { organizationId, postId: comment, emoji: "👍", active: true },
	});
	const session = await getWorkspaceSummary();
	expect.assert(session);
	await env.CORE_DB.prepare(
		"update organization_member set role = 'admin' where user_id = ? and organization_id = ?",
	)
		.bind(session.user.id, organizationId)
		.run();
	client.cookie = member;
	await remove(support.id);
	await expect(remove(support.id)).rejects.toMatchObject({ status: 404 });
	expect((await getWorkspaceSummary())?.channels).toEqual([general]);
	expect(
		(
			await getFeed({ data: { organizationId, channelId: null, before: null } })
		).posts.map((p) => p.id),
	).toEqual([keep]);
	expect(
		await env.WORKSPACE_DB_001.prepare(
			"select count(*) as n from reaction",
		).first("n"),
	).toBe(0);
	client.cookie = owner;
	await remove(general.id);
	expect((await getWorkspaceSummary())?.channels).toEqual([]);
	await createChannel({ data: { organizationId, name: "New channel" } });
	expect((await getWorkspaceSummary())?.channels).toHaveLength(1);
});
