import { expect, test } from "vitest";
import { getCoreDb, getWorkspaceDb } from "#/db/index.ts";
import { organization, organizationMember } from "#/db/schema.ts";
import { createChannel } from "#/functions/channels.ts";
import { acceptOrganizationInvite } from "#/functions/invites.ts";
import {
	getWorkspaceSummary,
	renameWorkspace,
	switchWorkspace,
	updateWorkspaceLogo,
} from "#/functions/workspace.ts";
import { createRequestContext } from "#/server/context.ts";
import { provisionWorkspace } from "#/server/provision-workspace.ts";
import { serveWorkspaceLogo } from "#/server/workspace-logo.ts";
import { client, env, login, setup } from "./fixtures.ts";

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
