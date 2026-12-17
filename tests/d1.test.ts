import { readdirSync, readFileSync } from "node:fs";
import { Miniflare } from "miniflare";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { getCoreDb, getWorkspaceDb } from "#/db/index.ts";
import { organization, organizationMember } from "#/db/schema.ts";
import { getAuthProviders } from "#/lib/auth-session.ts";
import { acceptOrganizationInvite } from "#/lib/invites.ts";
import { completeOnboarding, getOnboardingStatus } from "#/lib/onboarding.ts";
import {
	createOrganizationChannel,
	createOrganizationInvite,
	getWorkspaceSettings,
	getWorkspaceSummary,
	updateOrganizationChannel,
	updateOrganizationMemberRole,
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
		validator(validate: (input: unknown) => unknown) {
			return {
				handler:
					(fn: (options: { data: unknown }) => unknown) =>
					({ data }: { data: unknown }) =>
						fn({ data: validate(data) }),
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
		TOWNSQR_EMAIL_ENABLED: "false",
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

function setup(inviteCode: string, channelNames = ["General"]) {
	return completeOnboarding({
		data: {
			organizationName: inviteCode,
			organizationType: "startup",
			inviteCode,
			channelNames,
		},
	});
}

test("Better Auth, isolated workspace settings, invite retry and explicit active membership", async () => {
	await login("alice");
	const owner = await login("alice", "sign-in");
	const { organizationId: a } = await setup("TEAMAA");
	expect((await setup("TEAMAA")).organizationId).toBe(a);
	const channel = await createOrganizationChannel({
		data: { organizationId: a, name: "Private" },
	});
	expect.assert(channel.id);
	await updateOrganizationChannel({
		data: { organizationId: a, channelId: channel.id, name: "Project" },
	});
	const invite = {
		organizationId: a,
		channelAccess: "selected-only",
		channelIds: [channel.id],
		email: "bob@example.com",
		role: "member",
	};
	vi.spyOn(console, "info").mockImplementation(() => {});
	await createOrganizationInvite({ data: invite });
	await createOrganizationInvite({ data: invite });
	const settings = await getWorkspaceSettings({ data: a });
	expect(settings?.invites).toMatchObject([
		{ channelIds: [channel.id], status: "pending" },
	]);
	expect(settings?.channels.map((c) => c.name)).toContain("Project");

	const bob = await login("bob");
	const { organizationId: b } = await setup("TEAMBB");
	expect(await getWorkspaceSummary({ data: a })).toBeNull();
	await expect(
		createOrganizationChannel({ data: { organizationId: a, name: "Invalid" } }),
	).rejects.toMatchObject({ status: 404 });
	expect((await getWorkspaceSummary({ data: b }))?.channels).toHaveLength(1);
	for (let i = 0; i < 2; i++)
		await acceptOrganizationInvite({ data: { inviteCode: "TEAMAA" } });
	const status = await getOnboardingStatus();
	expect(status.organization).toMatchObject({ id: a, inviteCode: "" });
	expect(status.organization).not.toHaveProperty("databaseBinding");
	expect((await getWorkspaceSettings({ data: a }))?.invites).toEqual([]);
	await expect(
		createOrganizationChannel({ data: { organizationId: a, name: "Invalid" } }),
	).rejects.toMatchObject({ status: 403 });
	client.cookie = owner;
	const joined = await getWorkspaceSettings({ data: a });
	expect(joined?.members).toHaveLength(2);
	expect(joined?.invites[0].status).toBe("accepted");
	const member = joined?.members.find(
		(m) => m.user.email === "bob@example.com",
	);
	expect.assert(member);
	await updateOrganizationMemberRole({
		data: { organizationId: a, memberId: member.id, role: "admin" },
	});
	client.cookie = bob;
	expect((await getWorkspaceSummary({ data: a }))?.member.role).toBe("admin");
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
	await expect(setup("FULL01")).rejects.toMatchObject({ status: 409 });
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
				type: "startup",
				inviteCode: `TEAM0${index}`,
				channels: [{ name: "General", slug: "general" }],
				inviteEmails: [],
			}),
		),
	);
	const [a, b] = results.map((result) => result.workspace);
	expect(a.databaseBinding).not.toEqual(b.databaseBinding);
	await getWorkspaceDb(env, a);
	await getWorkspaceDb(env, b);
});

test("a retry after failed core activation reuses committed workspace data", async () => {
	await login("activation");
	await env.CORE_DB.prepare(
		"CREATE TRIGGER fail_activation BEFORE INSERT ON organization_member BEGIN SELECT RAISE(ABORT,'simulate failure'); END",
	).run();
	await expect(setup("RETRY2", ["Original"])).rejects.toThrow();
	expect((await getOnboardingStatus()).organization).toBeNull();
	expect(await getCoreDb(env).select().from(organization)).toMatchObject([
		{ state: "provisioning" },
	]);
	await env.CORE_DB.prepare("DROP TRIGGER fail_activation").run();
	const { organizationId } = await setup("RETRY2", ["Duplicate"]);
	const summary = await getWorkspaceSummary({ data: organizationId });
	expect(summary?.channels).toMatchObject([{ name: "Original" }]);
	expect(summary?.members).toHaveLength(1);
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
	expect((await getOnboardingStatus()).organization).toBeNull();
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

test("large onboarding and channel selection stay under D1's statement parameter cap", async () => {
	await login("bulk");
	vi.spyOn(console, "info").mockImplementation(() => {});
	const { organizationId } = await completeOnboarding({
		data: {
			organizationName: "Bulk",
			organizationType: "startup",
			inviteCode: "BULK01",
			inviteEmails: Array.from(
				{ length: 105 },
				(_, i) => `person${i}@example.com`,
			),
			channelNames: Array.from({ length: 105 }, (_, i) => `channel-${i}`),
		},
	});
	const settings = await getWorkspaceSettings({ data: organizationId });
	expect(settings?.invites).toHaveLength(105);
	expect(settings?.channels).toHaveLength(105);
	await createOrganizationInvite({
		data: {
			organizationId,
			channelAccess: "selected-only",
			channelIds: settings?.channels.map((c) => c.id),
			email: "new@example.com",
			role: "member",
		},
	});
	const updated = await getWorkspaceSettings({ data: organizationId });
	expect(
		updated?.invites.find((i) => i.email === "new@example.com")?.channelIds,
	).toHaveLength(105);
});
