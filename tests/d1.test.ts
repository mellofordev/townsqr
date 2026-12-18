import { readdirSync, readFileSync } from "node:fs";
import { Miniflare } from "miniflare";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { getCoreDb, getWorkspaceDb } from "#/db/index.ts";
import {
	organization,
	organizationMember,
	workspaceInvitation,
} from "#/db/schema.ts";
import { getAccountInfo, updateAvatar } from "#/functions/account.ts";
import { getAuthProviders } from "#/functions/auth-session.ts";
import {
	getChannelAccess,
	setChannelMemberAccess,
	updateChannelAccess,
} from "#/functions/channel-access.ts";
import {
	createChannel,
	deleteChannel,
	renameChannel,
} from "#/functions/channels.ts";
import {
	getDirectInbox,
	getDirectMessages,
	sendDirectMessage,
} from "#/functions/direct-messages.ts";
import {
	deletePost,
	findPeople,
	getFeed,
	publish,
	publishWithFiles,
	setReaction,
} from "#/functions/feed.ts";
import { acceptOrganizationInvite } from "#/functions/invites.ts";
import {
	createWorkspace,
	getWorkspacePeople,
	getWorkspaceSummary,
	renameWorkspace,
	switchWorkspace,
	updateWorkspaceLogo,
} from "#/functions/workspace.ts";
import {
	changeMemberRole,
	changeSharedInvite,
	createWorkspaceInvitation,
	getWorkspaceAccess,
	removeWorkspaceMember,
	revokeWorkspaceInvitation,
} from "#/functions/workspace-admin.ts";
import { conversations } from "#/lib/posts.ts";
import { serveAvatar } from "#/server/avatar.ts";
import { createRequestContext } from "#/server/context.ts";
import type { AppEnv } from "#/server/env.ts";
import { provisionWorkspace } from "#/server/provision-workspace.ts";
import { serveWorkspaceLogo } from "#/server/workspace-logo.ts";
import { mergeHistory } from "#/store/direct-messages.ts";
import { roomEvent } from "#/types/realtime.ts";

let env: AppEnv & { WORKSPACE_DB_001: AppEnv["CORE_DB"] };

function itemAt<T>(items: readonly T[], index = 0): T {
	const item = items[index];
	expect.assert(
		item !== undefined,
		`Expected item ${index} in array of length ${items.length}`,
	);
	return item;
}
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
	const { auth } = await import("#/server/auth.ts");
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

test("profile photos follow workspace membership and are retired on replacement or removal", async () => {
	const upload = (bytes: Uint8Array<ArrayBuffer>) => {
		const data = new FormData();
		data.set("photo", new File([bytes], "photo.jpg", { type: "image/jpeg" }));
		return updateAvatar({ data });
	};
	const read = (url: string) =>
		serveAvatar(new Request(new URL(url, "http://localhost:3000")));
	const stored = async () =>
		(await env.ATTACHMENTS?.list({ prefix: "avatars/" }))?.objects;
	const jpeg = new Uint8Array([255, 216, 255, 224, 0, 2, 255, 217]);
	await expect(upload(jpeg)).rejects.toMatchObject({ status: 401 });
	const owner = await login("artist");
	const { organizationId } = await setup("Studio");
	const studio = await getWorkspaceSummary();
	expect.assert(studio?.inviteCode);
	const channelId = itemAt(studio.channels).id;
	await publish({
		data: {
			organizationId,
			body: "Hello",
			target: { kind: "channel", channelId },
		},
	});
	await expect(upload(new TextEncoder().encode("<svg/>"))).rejects.toThrow();
	await expect(upload(new Uint8Array(256 * 1024 + 1))).rejects.toThrow();
	expect(await stored()).toHaveLength(0);
	await upload(jpeg);
	const url = (await getWorkspaceSummary())?.user.image;
	expect.assert(url);
	const response = await read(url);
	expect(response.headers.get("Content-Type")).toBe("image/jpeg");
	expect(new Uint8Array(await response.arrayBuffer())).toEqual(jpeg);
	client.cookie = "";
	expect((await read(url)).status).toBe(404);
	await login("reader");
	expect((await read(url)).status).toBe(404);
	await acceptOrganizationInvite({ data: { inviteCode: studio.inviteCode } });
	expect((await read(url)).status).toBe(200);
	const feed = await getFeed({
		data: { organizationId, channelId, before: null },
	});
	expect(itemAt(feed.posts).authorImage).toBe(url);
	expect((await getWorkspaceSummary())?.user.image).toBeUndefined();

	client.cookie = owner;
	await upload(jpeg);
	const next = (await getWorkspaceSummary())?.user.image;
	expect.assert(next);
	expect(next).not.toBe(url);
	expect((await read(url)).status).toBe(404);
	expect(await stored()).toHaveLength(1);
	const remove = new FormData();
	remove.set("remove", "true");
	await updateAvatar({ data: remove });
	expect((await read(next)).status).toBe(404);
	expect((await getWorkspaceSummary())?.user.image).toBeUndefined();
	expect(await stored()).toHaveLength(0);
});

test("workspace branding is shared with members and editable only by owners and admins", async () => {
	const owner = await login("owner");
	const { organizationId } = await setup("Studio");
	const studio = await getWorkspaceSummary();
	expect.assert(studio?.inviteCode);
	const rename = (name: string) =>
		renameWorkspace({ data: { organizationId, name } });
	const logo = (bytes: Uint8Array<ArrayBuffer> | null) => {
		const data = new FormData();
		data.set("organizationId", organizationId);
		if (bytes)
			data.set("logo", new File([bytes], "logo.png", { type: "image/png" }));
		else data.set("remove", "true");
		return updateWorkspaceLogo({ data });
	};
	const read = (url: string) =>
		serveWorkspaceLogo(new Request(new URL(url, "http://localhost:3000")));
	const stored = async () =>
		(await env.ATTACHMENTS?.list({ prefix: "workspace-logos/" }))?.objects;
	const png = Uint8Array.from(
		Buffer.from(
			"iVBORw0KGgoAAAANSUhEUgAAAQAAAAEAAQAAAAB0CZXLAAAAH0lEQVR4nO3BAQ0AAADCoPdPbQ43oAAAAAAAAAAAvg0hAAAB8Wch7gAAAABJRU5ErkJggg==",
			"base64",
		),
	);

	await expect(rename(" x ")).rejects.toThrow();
	await expect(rename("x".repeat(81))).rejects.toThrow();
	await expect(logo(new TextEncoder().encode("<svg/>"))).rejects.toThrow();
	await expect(logo(new Uint8Array(321 * 1024))).rejects.toThrow();
	expect(await stored()).toHaveLength(0);
	await rename("  Orchard  ");
	await logo(png);
	const url = (await getWorkspaceSummary())?.logo;
	expect.assert(url);
	client.cookie = "";
	expect((await read(url)).status).toBe(404);
	await expect(logo(null)).rejects.toMatchObject({ status: 401 });
	await login("teammate");
	const other = await setup("Separate");
	expect((await read(url)).status).toBe(404);
	await expect(rename("Forbidden")).rejects.toMatchObject({ status: 404 });
	await expect(logo(png)).rejects.toMatchObject({ status: 404 });
	await acceptOrganizationInvite({ data: { inviteCode: studio.inviteCode } });
	const joined = await getWorkspaceSummary();
	expect.assert(joined);
	expect(joined).toMatchObject({
		name: "Orchard",
		logo: url,
		canManageWorkspace: false,
	});
	expect(joined.choices).toContainEqual({
		id: organizationId,
		name: "Orchard",
		logo: url,
	});
	const response = await read(url);
	expect(response.headers.get("Content-Type")).toBe("image/png");
	expect(new Uint8Array(await response.arrayBuffer())).toEqual(png);
	await expect(rename("Forbidden")).rejects.toMatchObject({ status: 403 });
	await expect(logo(png)).rejects.toMatchObject({ status: 403 });
	await expect(logo(null)).rejects.toMatchObject({ status: 403 });
	await switchWorkspace({ data: other });
	expect((await getWorkspaceSummary())?.logo).toBeUndefined();
	expect((await read(url)).status).toBe(200);
	await switchWorkspace({ data: { organizationId } });
	await env.CORE_DB.prepare(
		"update organization_member set role = 'admin' where user_id = ? and organization_id = ?",
	)
		.bind(joined.user.id, organizationId)
		.run();
	await rename("Meadow");
	await logo(png);
	const next = (await getWorkspaceSummary())?.logo;
	expect.assert(next);
	expect((await read(url)).status).toBe(404);
	expect(await stored()).toHaveLength(1);
	client.cookie = owner;
	expect((await getWorkspaceSummary())?.name).toBe("Meadow");
	await logo(null);
	expect((await read(next)).status).toBe(404);
	expect((await getWorkspaceSummary())?.logo).toBeUndefined();
	expect(await stored()).toHaveLength(0);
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
	expect.assert(spare);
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
	const [a, b] = await Promise.all([
		provisionWorkspace(first, { name: "Workspace 0" }),
		provisionWorkspace(second, { name: "Workspace 1" }),
	]);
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
	const channelId = itemAt(studio.channels).id;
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
	const conversation = itemAt(conversations((await feed()).posts));
	expect(conversation.replies[0]?.replies[0]?.replies[0]?.id).toBe(deeper);
	expect(conversation.commentCount).toBe(3);
	await react(false);
	expect(itemAt((await feed()).posts).reactions).toEqual([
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
	expect.assert(general && support);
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
	const channelId = itemAt(workspace.channels).id;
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
	expect(itemAt(await feed()).canDelete).toBe(true);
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

test("the workspace card edits one grant at a time and only on restricted channels", async () => {
	const owner = await login("owner");
	const data = await setup("Studio");
	const workspace = await getWorkspaceSummary();
	expect.assert(workspace?.inviteCode);
	const channel = { ...data, channelId: itemAt(workspace.channels).id };
	const invite = { data: { inviteCode: workspace.inviteCode } };
	const bob = await login("bob");
	const other = await setup("Other");
	const foreign = itemAt((await getWorkspaceAccess({ data: other })).members);
	await acceptOrganizationInvite(invite);
	await login("jay");
	await acceptOrganizationInvite(invite);
	client.cookie = owner;
	const roster = async () => (await getWorkspaceAccess({ data })).members;
	const members = await roster();
	const manager = members.find((m) => m.automatic);
	const [first, second] = members.filter((m) => !m.automatic);
	expect.assert(first && second && manager);
	const grant = (memberId: string, granted = true) =>
		setChannelMemberAccess({ data: { ...channel, memberId, granted } });
	await expect(grant(first.id)).rejects.toMatchObject({ status: 409 });
	await updateChannelAccess({ data: { ...channel, restricted: true } });
	await expect(grant(manager.id)).rejects.toMatchObject({ status: 403 });
	await expect(grant(foreign.id)).rejects.toMatchObject({ status: 403 });
	client.cookie = bob;
	await expect(grant(first.id)).rejects.toMatchObject({ status: 403 });
	client.cookie = owner;
	await grant(first.id);
	await grant(second.id);
	// A second manager selecting Restricted from a stale menu must not revoke either member.
	await updateChannelAccess({ data: { ...channel, restricted: true } });
	const selected = async () =>
		(await roster())
			.filter((m) => m.channelIds.includes(channel.channelId))
			.map((m) => m.id);
	expect(await selected()).toEqual([first.id, second.id]);
	await grant(first.id, false);
	expect(await selected()).toEqual([second.id]);
	await updateChannelAccess({ data: { ...channel, restricted: false } });
	await expect(grant(first.id)).rejects.toMatchObject({ status: 409 });
	expect(await selected()).toEqual([]);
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
	expect.assert(other);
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
	expect(itemAt((await all()).posts).id).toBe(root);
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
	expect((await all()).posts[0]?.reactions[0]?.count).toBe(1);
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
	expect.assert(general && support);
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

test("direct messages persist across both ends, are retry-safe and stay private even from owners", async () => {
	const { searchKnowledge } = await import("#/functions/knowledge.ts");
	const { enableRoom } = await import("./room-worker.ts");
	const { upgrade } = await import("#/server/realtime.ts");
	await enableRoom(mf, env);
	const owner = await login("dm-owner");
	const { organizationId } = await setup("Studio");
	const team = await getWorkspaceSummary();
	expect.assert(team?.inviteCode);
	const join = { data: { inviteCode: team.inviteCode } };
	const inbox = () => getDirectInbox({ data: { organizationId } });
	const history = (peerId: string | null) =>
		getDirectMessages({ data: { organizationId, peerId, before: null } });
	const send = (
		peerId: string | null,
		body: string,
		clientId: string = crypto.randomUUID(),
	) => sendDirectMessage({ data: { organizationId, peerId, body, clientId } });
	expect(await inbox()).toMatchObject([{ memberId: null, latest: null }]);
	const a = await login("dm-a");
	await expect(inbox()).rejects.toMatchObject({ status: 404 });
	await expect(send(null, "outside")).rejects.toMatchObject({ status: 404 });
	await acceptOrganizationInvite(join);
	const b = await login("dm-b");
	await acceptOrganizationInvite(join);
	const aId = (await inbox()).find(
		(person) => person.name === "dm-a",
	)?.memberId;
	expect.assert(aId);
	client.cookie = a;
	const bId = (await inbox()).find(
		(person) => person.name === "dm-b",
	)?.memberId;
	expect.assert(bId);

	const connect = async (cookie: string) => {
		const origin = "http://localhost:3000";
		const response = await upgrade(
			new Request(`${origin}/api/realtime?workspace=${organizationId}`, {
				headers: { cookie, origin, Upgrade: "websocket" },
			}),
			env,
		);
		const ws = (response as import("miniflare").Response).webSocket;
		expect.assert(ws);
		const events: unknown[] = [];
		ws.addEventListener("message", (event) =>
			events.push(JSON.parse(String(event.data))),
		);
		ws.accept();
		return { ws, events };
	};
	const first = await connect(a);
	const second = await connect(b);
	const admin = await connect(owner);
	const changed = { type: "dm.changed" };
	const clientId = crypto.randomUUID();
	const body = "Private [[project:Secret]]\nsecond line";
	const id = await send(bId, `  ${body} `, clientId);
	expect(await send(bId, body, clientId)).toBe(id);
	await expect(send(null, body, clientId)).rejects.toMatchObject({
		status: 409,
	});
	await expect(send(bId, "  ")).rejects.toThrow();
	await expect(send(bId, "x".repeat(20_001))).rejects.toThrow();
	await vi.waitFor(() => expect(second.events).toEqual([changed]));
	expect(first.events).toEqual([changed]);
	expect((await history(bId)).messages).toMatchObject([
		{ id, body, mine: true },
	]);
	await send(null, "personal note");
	expect((await history(null)).messages).toMatchObject([
		{ body: "personal note", mine: true },
	]);
	client.cookie = b;
	expect((await history(null)).messages).toEqual([]);
	expect((await history(aId)).messages).toMatchObject([
		{ id, body, mine: false },
	]);
	expect(
		(await inbox()).find((person) => person.memberId === aId)?.latest,
	).toMatchObject({
		id,
		preview: body,
		mine: false,
	});
	await send(aId, "reply");
	await vi.waitFor(() =>
		expect(first.events).toEqual([changed, changed, changed]),
	);
	expect(second.events).toEqual([changed, changed]);
	expect(admin.events).toEqual([]);
	for (const { ws } of [first, second, admin]) ws.close();

	client.cookie = owner;
	expect((await history(aId)).messages).toEqual([]);
	expect((await history(bId)).messages).toEqual([]);
	expect((await inbox()).every((person) => !person.latest)).toBe(true);
	client.cookie = a;
	expect((await history(bId)).messages).toMatchObject([
		{ id, body, mine: true },
		{ body: "reply", mine: false },
	]);
	expect(
		(await getFeed({ data: { organizationId, channelId: null, before: null } }))
			.posts,
	).toEqual([]);
	expect((await searchKnowledge({ data: { organizationId } })).sources).toEqual(
		[],
	);

	await env.CORE_DB.prepare("delete from organization_member where id = ?")
		.bind(bId)
		.run();
	await expect(history(bId)).rejects.toMatchObject({ status: 404 });
	await expect(send(bId, "gone")).rejects.toMatchObject({ status: 404 });
	client.cookie = b;
	await expect(history(aId)).rejects.toMatchObject({ status: 404 });
	await acceptOrganizationInvite(join);
	expect((await history(aId)).messages).toEqual([]);
});

test("Yourself is workspace scoped and pages backwards without gaps as new messages arrive", async () => {
	const owner = await login("notes");
	const { organizationId } = await setup("Home");
	const send = (body: string) =>
		sendDirectMessage({
			data: {
				organizationId,
				peerId: null,
				body,
				clientId: crypto.randomUUID(),
			},
		});
	const history = (before: number | null) =>
		getDirectMessages({ data: { organizationId, peerId: null, before } });
	const first = await send("first");
	await env.WORKSPACE_DB_001.prepare(`
		insert into direct_message (conversation,sender_id,client_id,body)
		select conversation,sender_id,'seed-' || value,'note ' || value
		from direct_message,json_each(?) where direct_message.id = ?
	`)
		.bind(JSON.stringify(Array.from({ length: 50 }, (_, i) => i)), first)
		.run();
	const page = await history(null);
	expect(page.messages).toHaveLength(50);
	expect(page.before).toBe(itemAt(page.messages).id);
	expect.assert(page.before);
	await send("newest");
	const earlier = await history(page.before);
	expect(earlier.messages).toMatchObject([
		{ id: first, body: "first", mine: true },
	]);
	expect(earlier.before).toBeUndefined();
	const loaded = {
		before: earlier.before,
		messages: [...earlier.messages, ...page.messages],
	};
	const refreshed = mergeHistory(loaded, await history(null));
	expect(refreshed.messages.map((message) => message.body)).toEqual([
		...loaded.messages.map((message) => message.body),
		"newest",
	]);
	expect(refreshed.before).toBeUndefined();
	// A reconnect without overlap must retain the new cursor for backfill.
	expect(mergeHistory(earlier, page)).toEqual(page);
	await login("other-owner");
	const other = await setup("Other");
	const second = await getWorkspaceSummary();
	expect.assert(second?.inviteCode);
	client.cookie = owner;
	await acceptOrganizationInvite({ data: { inviteCode: second.inviteCode } });
	const contacts = await getDirectInbox({ data: other });
	expect(itemAt(contacts)).toMatchObject({ memberId: null, latest: null });
	const member = itemAt(contacts, 1).memberId;
	expect.assert(member);
	await expect(
		sendDirectMessage({
			data: {
				organizationId,
				peerId: member,
				body: "wrong workspace",
				clientId: crypto.randomUUID(),
			},
		}),
	).rejects.toMatchObject({ status: 404 });
	await expect(
		getDirectMessages({
			data: { organizationId, peerId: member, before: null },
		}),
	).rejects.toMatchObject({ status: 404 });
	client.cookie = "";
	await expect(history(null)).rejects.toMatchObject({ status: 401 });
});

test("the DM directory and ontology keep memberships and visible sources scoped to the workspace", async () => {
	const { searchKnowledge } = await import("#/functions/knowledge.ts");
	const { entitiesFor, connectionsFor, entityFilter } = await import(
		"#/lib/ontology-graph.ts"
	);
	const owner = await login("author");
	const { organizationId } = await setup("Studio");
	const directory = () => getWorkspacePeople({ data: { organizationId } });
	expect(await directory()).toEqual([]);
	const workspace = await getWorkspaceSummary();
	expect.assert(workspace?.inviteCode);
	const channelId = itemAt(workspace.channels).id;
	const guest = await login("teammate");
	await setup("Elsewhere");
	await expect(directory()).rejects.toMatchObject({ status: 404 });
	await acceptOrganizationInvite({
		data: { inviteCode: workspace.inviteCode },
	});
	const [author] = await directory();
	expect.assert(author);
	expect(author).toEqual({
		memberId: expect.any(String),
		name: "author",
		role: "owner",
	});
	const tagged = await publish({
		data: {
			organizationId,
			target: { kind: "channel", channelId },
			body: "@author joined [[team:Design]] for [[project:Design]].",
			mentions: [author],
		},
	});
	client.cookie = owner;
	expect(await directory()).toEqual([
		{ memberId: expect.any(String), name: "teammate", role: "member" },
	]);
	const reply = await publish({
		data: {
			organizationId,
			target: { kind: "reply", parentId: tagged },
			body: "[[project:design]] looks good.",
		},
	});
	const byPerson = () =>
		searchKnowledge({
			data: {
				organizationId,
				...entityFilter({ kind: "person", key: author.memberId }),
			},
		});
	client.cookie = guest;
	const sources = (await byPerson()).sources;
	expect(sources.map((item) => item.id)).toEqual([reply, tagged]);
	const nodes = entitiesFor(sources);
	const project = nodes.find((node) => node.id === "project:design");
	const team = nodes.find((node) => node.id === "team:design");
	const person = nodes.find((node) => node.ref.key === author.memberId);
	expect.assert(project && team && person);
	expect(person.sources.get(tagged)).toBe("tagged");
	expect(person.sources.get(reply)).toBe("author");
	expect(project.sources.size).toBe(2);
	expect(connectionsFor([project, team])).toMatchObject([
		{ relation: "mentioned with", posts: new Set([tagged]) },
	]);
	expect(connectionsFor([project, person])).toMatchObject([
		{ posts: new Set([tagged, reply]) },
	]);
	client.cookie = owner;
	await updateChannelAccess({
		data: { organizationId, channelId, memberIds: [] },
	});
	client.cookie = guest;
	expect(entitiesFor((await byPerson()).sources)).toEqual([]);
	expect(await directory()).toEqual([author]);
	client.cookie = "";
	await expect(directory()).rejects.toMatchObject({ status: 401 });
});

test("knowledge follows its source across grants, soft deletes, and workspace boundaries", async () => {
	const { searchKnowledge } = await import("#/functions/knowledge.ts");
	const owner = await login("knowledge-owner");
	const { organizationId } = await setup("Research");
	const team = await getWorkspaceSummary();
	expect.assert(team?.inviteCode);
	const channelId = itemAt(team.channels).id;
	const concept = { kind: "project" as const, key: "ATLAS" };
	const lookup = () => searchKnowledge({ data: { organizationId, concept } });
	const decisions = () =>
		searchKnowledge({ data: { organizationId, tagKind: "decision" } });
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
	const source = itemAt((await lookup()).sources, 1);
	expect((await decisions()).sources.map((item) => item.id)).toEqual([reply]);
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
	expect((await decisions()).sources).toEqual([]);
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

test("Town messages, live updates and video signals are limited to authorized channels", async () => {
	const { enableRoom } = await import("./room-worker.ts");
	const { upgrade } = await import("#/server/realtime.ts");
	await enableRoom(mf, env);
	const owner = await login("room-owner");
	const { organizationId } = await setup("Live");
	await createChannel({ data: { organizationId, name: "Other" } });
	const team = await getWorkspaceSummary();
	expect.assert(team?.inviteCode);
	const [general, other] = team.channels;
	expect.assert(general && other);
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
		const events: import("#/types/realtime.ts").RoomEvent[] = [];
		const closed = vi.fn();
		ws.addEventListener("close", (event) => closed(event.code));
		ws.addEventListener("message", (event) =>
			events.push(roomEvent.parse(JSON.parse(String(event.data)))),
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
	const latestTown = (socket: typeof a) =>
		socket.events.filter((event) => event.type === "town").at(-1);
	const messages = async () =>
		(
			await getFeed({
				data: { organizationId, channelId: general.id, before: null },
			})
		).posts.filter((post) => post.town !== undefined);
	a.send({ type: "start", name: "spoof" });
	await vi.waitFor(() =>
		expect(latestTown(b)).toMatchObject({
			type: "town",
			count: 1,
			peers: [],
			self: null,
		}),
	);
	const postId = latestTown(b)?.postId;
	expect.assert(postId);
	expect(await messages()).toMatchObject([
		{
			id: postId,
			authorName: "room-owner",
			town: { status: "live", count: 1 },
		},
	]);
	b.send({ type: "start" });
	await vi.waitFor(() =>
		expect(b.events).toContainEqual(
			expect.objectContaining({
				type: "denied",
				reason: expect.stringContaining("already live"),
			}),
		),
	);
	expect(await messages()).toHaveLength(1);
	b.send({ type: "join", postId: postId + 1 });
	await vi.waitFor(() =>
		expect(b.events).toContainEqual({
			type: "denied",
			reason: "This Town has ended.",
		}),
	);
	b.send({ type: "join", postId });
	await vi.waitFor(() =>
		expect(latestTown(a)).toMatchObject({ type: "town", count: 2 }),
	);
	const roster = latestTown(a);
	expect.assert(roster?.type === "town");
	expect(await messages()).toMatchObject([
		{ id: postId, town: { status: "live", count: 2 } },
	]);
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
	b.send({ type: "video", source: "camera", enabled: true });
	b.send({ type: "video", source: "screen", enabled: true });
	b.send({ type: "mute", muted: true });
	await vi.waitFor(() =>
		expect(latestTown(a)).toMatchObject({
			peers: expect.arrayContaining([
				expect.objectContaining({
					id: peer.id,
					muted: true,
					camera: true,
					screen: true,
				}),
			]),
		}),
	);
	expect(outside.events).toEqual([
		{ type: "town", count: 0, postId: null, self: null, peers: [] },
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
				type: "town",
				count: 1,
				peers: [expect.objectContaining({ name: "room-owner" })],
			}),
		),
	);
	a.send({ type: "leave" });
	await vi.waitFor(() => expect(latestTown(a)?.count).toBe(0));
	expect(await messages()).toMatchObject([
		{ id: postId, town: { status: "ended" } },
	]);
	a.send({ type: "join", postId });
	await vi.waitFor(() =>
		expect(a.events).toContainEqual({
			type: "denied",
			reason: "This Town has ended.",
		}),
	);
	a.send({ type: "start" });
	await vi.waitFor(() => expect(latestTown(a)?.count).toBe(1));
	expect(latestTown(a)?.postId).not.toBe(postId);
	expect(await messages()).toHaveLength(2);
	a.send({ type: "feed.changed" });
	await vi.waitFor(() => expect(a.closed).toHaveBeenCalledWith(1008));
	// An existing manager socket must lose its cached permission on demotion.
	const guestMember = (
		await getWorkspaceAccess({ data: { organizationId } })
	).members.find((m) => m.role === "member");
	expect.assert(guestMember);
	const target = { organizationId, memberId: guestMember.id };
	await changeMemberRole({ data: { ...target, role: "admin" } });
	const manager = await connect(guest);
	manager.send({ type: "start" });
	await vi.waitFor(() => expect(latestTown(manager)?.count).toBe(1));
	await changeMemberRole({ data: { ...target, role: "member" } });
	await vi.waitFor(() => expect(manager.closed).toHaveBeenCalledWith(4003));
	expect((await open(guest)).status).toBe(404);
	const otherSocket = await connect(guest, other);
	otherSocket.send({ type: "start" });
	await vi.waitFor(() => expect(latestTown(otherSocket)?.count).toBe(1));
	await changeMemberRole({ data: { ...target, role: "admin" } });
	await changeMemberRole({ data: { ...target, role: "member" } });
	expect(otherSocket.closed).not.toHaveBeenCalled();
	await removeWorkspaceMember({ data: target });
	await vi.waitFor(() => expect(otherSocket.closed).toHaveBeenCalledWith(4003));
	expect(otherSocket.events).toContainEqual({ type: "workspace.removed" });
	expect(outside.events).not.toContainEqual({ type: "workspace.removed" });
	expect((await open(guest, other)).status).toBe(404);
	outside.ws.close();
});

test("private files and mentions follow channel grants, including file-only messages", async () => {
	const { serveAttachment } = await import("#/server/post-media.ts");
	const { searchKnowledge } = await import("#/functions/knowledge.ts");
	const owner = await login("owner");
	const { organizationId } = await setup("Studio");
	const team = await getWorkspaceSummary();
	expect.assert(team?.inviteCode);
	const channelId = itemAt(team.channels).id;
	const member = await login("teammate");
	await acceptOrganizationInvite({ data: { inviteCode: team.inviteCode } });
	client.cookie = owner;
	const scope = { organizationId, channelId };
	const people = () => findPeople({ data: { ...scope, term: "team" } });
	const person = itemAt(await people());
	expect(person.name).toBe("teammate");
	const form = new FormData();
	form.set(
		"message",
		JSON.stringify({
			organizationId,
			target: { kind: "channel", channelId },
			body: "",
		}),
	);
	form.append(
		"file",
		new File(["<svg></svg>"], "diagram.svg", { type: "image/png" }),
	);
	form.append(
		"file",
		new File([Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10])], "chart.png"),
	);
	const root = await publishWithFiles({ data: form });
	const reply = {
		organizationId,
		target: { kind: "reply" as const, parentId: root },
		body: "Review @teammate",
		mentions: [person],
	};
	await expect(
		publish({ data: { ...reply, body: "Review @teammate2" } }),
	).rejects.toMatchObject({ status: 403 });
	await publish({ data: reply });
	const feed = () => getFeed({ data: { ...scope, before: null } });
	const [message, answer] = (await feed()).posts;
	expect.assert(message && answer);
	expect(message.body).toBe("");
	expect(answer.mentions).toEqual([person]);
	expect(message.attachments.map((f) => f.preview)).toEqual([
		null,
		"image/png",
	]);
	const read = (i: number) =>
		serveAttachment(
			new Request(
				`http://localhost:3000/api/attachments?workspace=${organizationId}&post=${root}&file=${itemAt(message.attachments, i).id}`,
			),
		);
	expect(
		(
			await searchKnowledge({ data: { organizationId, filesOnly: true } })
		).sources.map((source) => source.id),
	).toEqual([root]);
	client.cookie = member;
	const svg = await read(0);
	expect(svg.headers.get("content-disposition")).toContain("attachment;");
	expect(await svg.text()).toBe("<svg></svg>");
	const image = await read(1);
	expect(image.headers.get("content-type")).toBe("image/png");
	await image.arrayBuffer();
	const files = () =>
		searchKnowledge({
			data: { organizationId, term: "diagram.svg", filesOnly: true },
		});
	expect((await files()).sources).toMatchObject([
		{ id: root, body: "diagram.svg, chart.png" },
	]);
	client.cookie = owner;
	await updateChannelAccess({ data: { ...scope, memberIds: [] } });
	expect(await people()).toEqual([]);
	await expect(publish({ data: reply })).rejects.toMatchObject({ status: 403 });
	client.cookie = member;
	expect((await read(0)).status).toBe(404);
	expect((await files()).sources).toEqual([]);
	await expect(publishWithFiles({ data: form })).rejects.toMatchObject({
		status: 404,
	});
	client.cookie = owner;
	expect((await env.ATTACHMENTS?.list())?.objects).toHaveLength(2);
	await deletePost({ data: { organizationId, postId: root } });
	expect((await env.ATTACHMENTS?.list())?.objects).toHaveLength(0);
	expect((await read(1)).status).toBe(404);
	expect((await feed()).posts[0]).toMatchObject({
		body: null,
		attachments: [],
	});
});

test("server rejects empty, oversized and excessive drafts before uploading files", async () => {
	await login("author");
	const { organizationId } = await setup("Team");
	const team = await getWorkspaceSummary();
	expect.assert(team);
	const target = {
		kind: "channel" as const,
		channelId: itemAt(team.channels).id,
	};
	const publishBody = (body: string) =>
		publish({ data: { organizationId, target, body } });
	await expect(publishBody(" ")).rejects.toThrow();
	await expect(publishBody("a".repeat(20_001))).rejects.toThrow();
	await publishBody("a".repeat(20_000));
	const data = new FormData();
	data.set("message", JSON.stringify({ organizationId, target, body: "" }));
	data.append("file", new File([""], "empty.txt"));
	await expect(publishWithFiles({ data })).rejects.toThrow(/empty/i);
	for (let i = 0; i < 5; i++)
		data.append("file", new File(["contents"], "note.txt"));
	await expect(publishWithFiles({ data })).rejects.toThrow();
	expect((await env.ATTACHMENTS?.list())?.objects).toHaveLength(0);
});

test("video previews verify their bytes and stream only authorized ranges", async () => {
	const { serveAttachment } = await import("#/server/post-media.ts");
	const owner = await login("producer");
	const { organizationId } = await setup("Studio");
	const team = await getWorkspaceSummary();
	expect.assert(team?.inviteCode);
	const channelId = itemAt(team.channels).id;
	const data = new FormData();
	data.set(
		"message",
		JSON.stringify({
			organizationId,
			target: { kind: "channel", channelId },
			body: "",
		}),
	);
	const mp4 = "\0\0\0\x10ftypisom\0\0\0\0abcdef";
	data.append("file", new File([mp4], "clip.mp4"));
	data.append(
		"file",
		new File(
			[
				new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 0x87, 0x42, 0x82, 0x84]),
				"webm",
			],
			"clip.webm",
		),
	);
	data.append("file", new File(["\0\0\0\x10ftypqt  \0\0\0\0"], "clip.mov"));
	data.append("file", new File(["<html>"], "fake.mp4", { type: "video/mp4" }));
	const id = await publishWithFiles({ data });
	const [message] = (
		await getFeed({ data: { organizationId, channelId, before: null } })
	).posts;
	expect.assert(message);
	expect(message.attachments.map((file) => file.preview)).toEqual([
		"video/mp4",
		"video/webm",
		"video/quicktime",
		null,
	]);
	const read = (index: number, range?: string, download = false) =>
		serveAttachment(
			new Request(
				`http://localhost:3000/api/attachments?workspace=${organizationId}&post=${id}&file=${itemAt(message.attachments, index).id}${download ? "&download=1" : ""}`,
				{ headers: range ? { Range: range } : {} },
			),
		);
	const fake = await read(3);
	expect(fake.headers.get("Content-Type")).toBe("application/octet-stream");
	expect(fake.headers.get("Content-Disposition")).toContain("attachment;");
	await fake.arrayBuffer();
	const viewer = await login("viewer");
	await acceptOrganizationInvite({ data: { inviteCode: team.inviteCode } });
	const middle = await read(0, "bytes=4-7");
	expect(middle.status).toBe(206);
	expect(middle.headers.get("Content-Range")).toBe("bytes 4-7/22");
	expect(middle.headers.get("Content-Length")).toBe("4");
	expect(middle.headers.get("Content-Type")).toBe("video/mp4");
	expect(middle.headers.get("Accept-Ranges")).toBe("bytes");
	expect(await middle.text()).toBe("ftyp");
	expect(await (await read(0, "bytes=-3")).text()).toBe("def");
	expect(await (await read(0, "bytes=16-")).text()).toBe("abcdef");
	expect(await (await read(0, "bytes=20-100")).text()).toBe("ef");
	const invalid = await read(0, "bytes=22-");
	expect(invalid.status).toBe(416);
	expect(invalid.headers.get("Content-Range")).toBe("bytes */22");
	const full = await read(0, undefined, true);
	expect(full.status).toBe(200);
	expect(full.headers.get("Content-Disposition")).toContain("attachment;");
	expect(await full.text()).toBe(mp4);
	// Simulate a video uploaded before the preview field supported videos.
	await env.WORKSPACE_DB_001.prepare(
		"UPDATE post SET attachments=json_set(attachments, '$[0].preview', NULL) WHERE id=?",
	)
		.bind(id)
		.run();
	const old = await read(0, "bytes=16-");
	expect(old.headers.get("Content-Type")).toBe("video/mp4");
	expect(await old.text()).toBe("abcdef");
	client.cookie = owner;
	await updateChannelAccess({
		data: { organizationId, channelId, memberIds: [] },
	});
	client.cookie = viewer;
	expect((await read(0, "bytes=0-1")).status).toBe(404);
	expect((await read(1, "bytes=9999-")).status).toBe(404);
});

test("personal invites require the matching account, work once and respect revocation and expiry", async () => {
	const owner = await login("owner");
	const data = await setup("Studio");
	const access = () => getWorkspaceAccess({ data });
	const invite = (email = "bob@example.com") =>
		createWorkspaceInvitation({ data: { ...data, email } });
	const join = (inviteCode: string) =>
		acceptOrganizationInvite({ data: { inviteCode } });
	await expect(invite("owner@example.com")).rejects.toMatchObject({
		status: 409,
	});
	const first = await invite(" Bob@EXAMPLE.com ");
	const pending = itemAt((await access()).invitations);
	expect(pending).toMatchObject({ email: "bob@example.com", code: first.code });
	await expect(invite()).rejects.toMatchObject({ status: 409 });
	await expect(join(first.code)).rejects.toMatchObject({ status: 404 });
	await login("outsider");
	const other = await setup("Other");
	await expect(access()).rejects.toMatchObject({ status: 404 });
	await expect(
		revokeWorkspaceInvitation({ data: { ...other, invitationId: pending.id } }),
	).rejects.toMatchObject({ status: 404 });
	client.cookie = owner;
	await revokeWorkspaceInvitation({
		data: { ...data, invitationId: pending.id },
	});
	const expired = await invite();
	await getCoreDb(env)
		.update(workspaceInvitation)
		.set({ expiresAt: new Date(0) });
	expect((await access()).invitations).toHaveLength(0);
	const current = await invite();
	await changeSharedInvite({ data: { ...data, action: "disable" } });
	await login("bob");
	for (const code of [first.code, expired.code])
		await expect(join(code)).rejects.toMatchObject({ status: 404 });
	expect(await getWorkspaceSummary()).toBeNull();
	await join(current.code.toLowerCase());
	expect(await getWorkspaceSummary()).toMatchObject({
		id: data.organizationId,
		role: "member",
	});
	await expect(join(current.code)).rejects.toMatchObject({ status: 404 });
	await expect(access()).rejects.toMatchObject({ status: 403 });
	await expect(invite("another@example.com")).rejects.toMatchObject({
		status: 403,
	});
	await expect(
		changeSharedInvite({ data: { ...data, action: "enable" } }),
	).rejects.toMatchObject({ status: 403 });
	client.cookie = owner;
	expect((await access()).invitations).toHaveLength(0);
	await expect(invite()).rejects.toMatchObject({ status: 409 });
});

test("shared links rotate, stay revoked after re-enabling and resolve pending invites on join", async () => {
	const owner = await login("owner");
	const data = await setup("Studio");
	const change = (action: "reset" | "enable" | "disable") =>
		changeSharedInvite({ data: { ...data, action } });
	const first = await getWorkspaceSummary();
	expect.assert(first?.inviteCode);
	await change("reset");
	const second = await getWorkspaceSummary();
	expect.assert(second?.inviteCode);
	await change("disable");
	expect((await getWorkspaceSummary())?.inviteCode).toBeNull();
	await expect(change("reset")).rejects.toMatchObject({ status: 409 });
	await change("enable");
	const third = await getWorkspaceSummary();
	expect.assert(third?.inviteCode);
	const personal = await createWorkspaceInvitation({
		data: { ...data, email: "bob@example.com" },
	});
	await login("bob");
	const join = (inviteCode: string) =>
		acceptOrganizationInvite({ data: { inviteCode } });
	for (const code of [first.inviteCode, second.inviteCode])
		await expect(join(code)).rejects.toMatchObject({ status: 404 });
	await join(third.inviteCode);
	await expect(join(personal.code)).rejects.toMatchObject({ status: 404 });
	client.cookie = owner;
	expect((await getWorkspaceAccess({ data })).invitations).toHaveLength(0);
});

test("only owners can grant and remove admin access within their own workspace", async () => {
	const owner = await login("owner");
	const data = await setup("Studio");
	const workspace = await getWorkspaceSummary();
	expect.assert(workspace?.inviteCode);
	const channel = { ...data, channelId: itemAt(workspace.channels).id };
	await updateChannelAccess({ data: { ...channel, memberIds: [] } });
	const bob = await login("bob");
	const other = await setup("Other");
	const foreign = itemAt((await getWorkspaceAccess({ data: other })).members);
	await acceptOrganizationInvite({
		data: { inviteCode: workspace.inviteCode },
	});
	expect((await getWorkspaceSummary())?.channels).toHaveLength(0);
	client.cookie = owner;
	const { members } = await getWorkspaceAccess({ data });
	const admin = members.find((m) => m.role === "member");
	const creator = members.find((m) => m.role === "owner");
	expect.assert(admin && creator);
	expect(admin).not.toHaveProperty("userId");
	const role = (memberId: string, role: "admin" | "member") =>
		changeMemberRole({ data: { ...data, memberId, role } });
	await expect(role(creator.id, "member")).rejects.toMatchObject({
		status: 404,
	});
	await expect(role(foreign.id, "admin")).rejects.toMatchObject({
		status: 404,
	});
	await role(admin.id, "admin");
	client.cookie = bob;
	expect((await getWorkspaceSummary())?.channels).toHaveLength(1);
	expect((await getWorkspaceAccess({ data })).members).toHaveLength(2);
	await expect(role(creator.id, "member")).rejects.toMatchObject({
		status: 403,
	});
	client.cookie = owner;
	await role(admin.id, "member");
	client.cookie = bob;
	expect((await getWorkspaceSummary())?.channels).toHaveLength(0);
	await expect(role(admin.id, "admin")).rejects.toMatchObject({ status: 403 });
});

test("removal protects the owner, preserves other workspaces and clears restricted access on rejoin", async () => {
	const owner = await login("owner");
	const data = await setup("Studio");
	const workspace = await getWorkspaceSummary();
	expect.assert(workspace?.inviteCode);
	const bob = await login("bob");
	const other = await setup("Second");
	const join = { data: { inviteCode: workspace.inviteCode } };
	await acceptOrganizationInvite(join);
	client.cookie = owner;
	const { members } = await getWorkspaceAccess({ data });
	const creator = members.find((m) => m.role === "owner");
	const member = members.find((m) => m.role === "member");
	expect.assert(member && creator);
	const remove = (memberId: string) =>
		removeWorkspaceMember({ data: { ...data, memberId } });
	await expect(remove(creator.id)).rejects.toMatchObject({ status: 404 });
	await updateChannelAccess({
		data: {
			...data,
			channelId: itemAt(workspace.channels).id,
			memberIds: [member.id],
		},
	});
	await changeMemberRole({
		data: { ...data, memberId: member.id, role: "admin" },
	});
	client.cookie = bob;
	await expect(remove(creator.id)).rejects.toMatchObject({ status: 403 });
	client.cookie = owner;
	await remove(member.id);
	await expect(remove(member.id)).rejects.toMatchObject({ status: 404 });
	client.cookie = bob;
	expect((await getWorkspaceSummary())?.id).toBe(other.organizationId);
	await expect(switchWorkspace({ data })).rejects.toMatchObject({
		status: 404,
	});
	await acceptOrganizationInvite(join);
	expect(await getWorkspaceSummary()).toMatchObject({
		role: "member",
		channels: [],
	});
});
