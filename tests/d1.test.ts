import { readdirSync, readFileSync } from "node:fs";
import { Miniflare } from "miniflare";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { getCoreDb, getWorkspaceDb } from "#/db/index.ts";
import { organization, organizationMember } from "#/db/schema.ts";
import { getAccountInfo } from "#/lib/account.ts";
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
	getChannelAccess,
	getWorkspaceSummary,
	renameChannel,
	switchWorkspace,
	updateChannelAccess,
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

test("account settings require a session and expose only sign-in methods and the join date", async () => {
	await expect(getAccountInfo()).rejects.toMatchObject({ status: 401 });
	await login("profile");
	expect(await getAccountInfo()).toEqual({
		hasGoogle: false,
		hasPassword: true,
		createdAt: expect.any(Date),
	});
});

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

test("channel settings and grants are scoped to managers and current workspace members", async () => {
	const owner = await login("owner");
	const { organizationId } = await setup("Studio");
	await createChannel({ data: { organizationId, name: "Support" } });
	const studio = await getWorkspaceSummary();
	expect.assert(studio?.inviteCode);
	const general = studio.channels.find((channel) => channel.slug === "general");
	const support = studio.channels.find((channel) => channel.slug === "support");
	expect.assert(general && support);
	const channelId = support.id;
	const data = { organizationId, channelId };
	const access = () => getChannelAccess({ data });
	const setAccess = (memberIds: string[] | null) =>
		updateChannelAccess({ data: { ...data, memberIds } });
	const rename = (name: string) => renameChannel({ data: { ...data, name } });
	await expect(rename("General")).rejects.toMatchObject({ status: 409 });
	await expect(rename("   ")).rejects.toThrow();
	expect(await rename("  Project   team ")).toEqual({ slug: "project-team" });
	expect((await getWorkspaceSummary())?.channels).toContainEqual({
		id: support.id,
		name: "Project team",
		slug: "project-team",
		restricted: false,
	});
	const member = await login("member");
	await setup("Elsewhere");
	const [other] = await getCoreDb(env)
		.select()
		.from(organizationMember)
		.then((rows) =>
			rows.filter((row) => row.organizationId !== organizationId),
		);
	await expect(access()).rejects.toMatchObject({ status: 404 });
	await acceptOrganizationInvite({ data: { inviteCode: studio.inviteCode } });
	await expect(access()).rejects.toMatchObject({ status: 403 });
	await expect(setAccess([])).rejects.toMatchObject({ status: 403 });
	await expect(rename("Changed")).rejects.toMatchObject({ status: 403 });
	const write = () =>
		publish({
			data: {
				organizationId,
				target: { kind: "channel", channelId },
				body: "Draft",
			},
		});
	const root = await write();
	const reply = () =>
		publish({
			data: {
				organizationId,
				target: { kind: "reply", parentId: root },
				body: "Reply",
			},
		});
	const react = (active: boolean) =>
		setReaction({
			data: { organizationId, postId: root, emoji: "👍", active },
		});
	await react(true);
	const all = () =>
		getFeed({ data: { organizationId, channelId: null, before: null } });
	client.cookie = owner;
	const { members } = await access();
	expect(members).toHaveLength(2);
	const selected = members.find((m) => !m.automatic);
	expect.assert(selected);
	await expect(setAccess([other.id])).rejects.toMatchObject({ status: 403 });
	await setAccess([selected.id]);
	expect(
		(await access()).members.find((m) => m.id === selected.id)?.selected,
	).toBe(true);
	client.cookie = member;
	expect((await all()).posts[0].id).toBe(root);
	await reply();
	client.cookie = owner;
	await setAccess([]);
	client.cookie = member;
	expect((await getWorkspaceSummary())?.channels).toEqual([general]);
	expect((await all()).posts).toEqual([]);
	for (const scope of [{ channelId }, { channelId: null, postId: root }]) {
		expect(
			(await getFeed({ data: { organizationId, ...scope, before: null } }))
				.posts,
		).toEqual([]);
	}
	await expect(write()).rejects.toMatchObject({ status: 404 });
	await expect(reply()).rejects.toMatchObject({ status: 404 });
	await expect(react(true)).rejects.toMatchObject({ status: 404 });
	await react(false);
	await expect(
		deletePost({ data: { organizationId, postId: root } }),
	).rejects.toMatchObject({ status: 404 });
	client.cookie = owner;
	expect((await all()).posts[0].reactions[0].count).toBe(1);
	await setAccess(null);
	client.cookie = member;
	expect((await all()).posts).toHaveLength(2);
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

test("knowledge follows its source across grants, soft deletes, and workspace boundaries", async () => {
	const { searchKnowledge } = await import("#/lib/knowledge.ts");
	const owner = await login("knowledge-owner");
	const { organizationId } = await setup("Research");
	const team = await getWorkspaceSummary();
	expect.assert(team?.inviteCode);
	const channelId = team.channels[0].id;
	const concept = { kind: "project" as const, key: "ATLAS" };
	const lookup = () => searchKnowledge({ data: { organizationId, concept } });
	const write = (body: string) =>
		publish({
			data: { organizationId, target: { kind: "channel", channelId }, body },
		});
	await write("First untagged post");
	const root = await write(
		"Shipping [[project: Atlas ]] by [[team:Design]] [[project:ATLAS]]",
	);
	const reply = await publish({
		data: {
			organizationId,
			target: { kind: "reply", parentId: root },
			body: "[[decision:Use navy]] for [[project:atlas]]",
		},
	});
	expect((await lookup()).sources).toMatchObject([
		{
			id: reply,
			threadId: root,
			replyTo: root,
			href: `/channels/general?post=${root}#comment-${reply}`,
		},
		{
			id: root,
			authoredBy: { name: "knowledge-owner" },
			inChannel: { id: channelId },
		},
	]);
	const source = (await lookup()).sources[1];
	expect(source.mentions).toHaveLength(2);
	expect(source.mentions).toContainEqual({
		kind: "team",
		label: "Design",
		key: "design",
	});
	expect(source.authoredBy).not.toHaveProperty("account");
	expect(
		(await searchKnowledge({ data: { organizationId, term: "untagged" } }))
			.sources,
	).toHaveLength(1);
	const guest = await login("knowledge-guest");
	await setup("Another workspace");
	await expect(lookup()).rejects.toMatchObject({ status: 404 });
	await acceptOrganizationInvite({ data: { inviteCode: team.inviteCode } });
	expect((await lookup()).sources).toHaveLength(2);
	client.cookie = owner;
	await updateChannelAccess({
		data: { organizationId, channelId, memberIds: [] },
	});
	client.cookie = guest;
	expect((await lookup()).sources).toEqual([]);
	await expect(write("[[topic:forbidden]]")).rejects.toMatchObject({
		status: 404,
	});
	client.cookie = owner;
	expect(
		(
			await searchKnowledge({
				data: { organizationId, concept: { kind: "topic", key: "forbidden" } },
			})
		).sources,
	).toEqual([]);
	await deletePost({ data: { organizationId, postId: root } });
	expect((await lookup()).sources.map((s) => s.id)).toEqual([reply]);
	const edges = () =>
		env.WORKSPACE_DB_001.prepare(
			"select count(*) as n from post_concept",
		).first("n");
	expect(await edges()).toBe(2);
	await deleteChannel({ data: { organizationId, channelId } });
	expect(await edges()).toBe(0);
});

test("live updates and huddle signals are limited to authorized channels", async () => {
	const { enableRoom } = await import("./room-worker.ts");
	const { upgrade } = await import("#/server/realtime.ts");
	await enableRoom(mf, env);
	const owner = await login("room-owner");
	const { organizationId } = await setup("Live");
	await createChannel({ data: { organizationId, name: "Other" } });
	const team = await getWorkspaceSummary();
	expect.assert(team?.inviteCode);
	const [general, other] = team.channels;
	const origin = "http://localhost:3000";
	const open = (cookie: string, channel = general, site = origin) =>
		upgrade(
			new Request(
				`${origin}/api/realtime?workspace=${organizationId}&channel=${channel.id}`,
				{
					headers: {
						cookie,
						origin: site,
						Upgrade: "websocket",
						"X-Viewer": "spoof",
					},
				},
			),
			env,
		);
	const connect = async (cookie: string, channel = general) => {
		const response = await open(cookie, channel);
		expect(response.status).toBe(101);
		const ws = (response as import("miniflare").Response).webSocket;
		expect.assert(ws);
		const events: import("#/lib/realtime.ts").RoomEvent[] = [];
		const closed = vi.fn();
		ws.addEventListener("close", (event) => closed(event.code));
		ws.addEventListener("message", (event) =>
			events.push(JSON.parse(String(event.data))),
		);
		ws.accept();
		const send = (payload: object) => ws.send(JSON.stringify(payload));
		return { ws, events, send, closed };
	};
	expect((await open("")).status).toBe(401);
	expect((await open(owner, general, "https://not-town.example")).status).toBe(
		403,
	);
	const guest = await login("room-guest");
	expect((await open(guest)).status).toBe(404);
	await acceptOrganizationInvite({ data: { inviteCode: team.inviteCode } });
	const a = await connect(owner);
	const b = await connect(guest);
	const outside = await connect(owner, other);
	const publishPost = () =>
		publish({
			data: {
				organizationId,
				target: { kind: "channel", channelId: general.id },
				body: "Text stays in D1",
			},
		});
	const root = await publishPost();
	const reply = await publish({
		data: {
			organizationId,
			target: { kind: "reply", parentId: root },
			body: "Synchronized comment",
		},
	});
	for (const active of [true, false]) {
		await setReaction({
			data: { organizationId, postId: root, emoji: "👍", active },
		});
	}
	await deletePost({ data: { organizationId, postId: reply } });
	await vi.waitFor(() =>
		expect(a.events.filter((event) => event.type === "feed.changed")).toEqual(
			Array(5).fill({ type: "feed.changed" }),
		),
	);
	expect(outside.events.some((e) => e.type === "feed.changed")).toBe(false);
	a.send({ type: "join", name: "spoof" });
	await vi.waitFor(() =>
		expect(b.events.at(-1)).toMatchObject({
			type: "huddle",
			count: 1,
			peers: [],
		}),
	);
	b.send({ type: "join" });
	await vi.waitFor(() =>
		expect(a.events.at(-1)).toMatchObject({ type: "huddle", count: 2 }),
	);
	const roster = a.events.at(-1);
	expect.assert(roster?.type === "huddle");
	const peer = roster.peers.find((p) => p.name === "room-guest");
	expect.assert(peer);
	const signal = { type: "offer", sdp: "test offer" };
	a.send({ type: "signal", to: peer.id, signal, from: "spoof" });
	await vi.waitFor(() =>
		expect(b.events).toContainEqual({
			type: "signal",
			from: roster.self,
			signal,
		}),
	);
	b.send({ type: "mute", muted: true });
	await vi.waitFor(() =>
		expect(a.events.at(-1)).toMatchObject({
			peers: expect.arrayContaining([
				expect.objectContaining({ id: peer.id, muted: true }),
			]),
		}),
	);
	expect(outside.events).toEqual([
		{ type: "huddle", count: 0, self: null, peers: [] },
	]);
	a.events.length = 0;
	client.cookie = owner;
	await updateChannelAccess({
		data: { organizationId, channelId: general.id, memberIds: [] },
	});
	await vi.waitFor(() => expect(b.closed).toHaveBeenCalledWith(4003));
	expect((await open(guest)).status).toBe(404);
	await vi.waitFor(() =>
		expect(a.events).toContainEqual(
			expect.objectContaining({
				type: "huddle",
				count: 1,
				peers: [expect.objectContaining({ name: "room-owner" })],
			}),
		),
	);
	a.send({ type: "feed.changed" });
	await vi.waitFor(() => expect(a.closed).toHaveBeenCalledWith(1008));
	outside.ws.close();
});
