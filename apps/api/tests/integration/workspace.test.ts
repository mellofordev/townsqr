import { expect, test, vi } from "vitest";
import { createRequestContext } from "#/core/context.ts";
import { getCoreDb } from "#/db/client.ts";
import { organization, organizationMember } from "#/db/schema/core.ts";
import { serveWorkspaceLogo } from "#/modules/workspaces/logo.ts";
import { provisionWorkspace } from "#/modules/workspaces/provision.ts";
import {
	api,
	client,
	env,
	login,
	request,
	setup,
	summary,
	workspaceDb,
} from "./fixtures.ts";

test("workspace branding is shared with members and editable only by owners and admins", async () => {
	const owner = await login("owner");
	const { organizationId } = await setup("Studio");
	const studio = await summary();
	expect.assert(studio?.inviteCode);
	const rename = (name: string) =>
		api.workspaces.rename({ organizationId, name });
	const logo = (bytes: Uint8Array<ArrayBuffer> | null) =>
		api.workspaces.setLogo(
			bytes
				? {
						organizationId,
						logo: new File([bytes], "logo.png", { type: "image/png" }),
					}
				: { organizationId, remove: true },
		);
	const read = (url: string) => serveWorkspaceLogo(request(url));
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
	const url = (await summary())?.logo;
	expect.assert(url);
	client.cookie = "";
	expect((await read(url)).status).toBe(404);
	await expect(logo(null)).rejects.toMatchObject({ status: 401 });
	await login("teammate");
	const other = await setup("Separate");
	expect((await read(url)).status).toBe(404);
	await expect(rename("Forbidden")).rejects.toMatchObject({ status: 404 });
	await expect(logo(png)).rejects.toMatchObject({ status: 404 });
	await api.workspaces.join({ inviteCode: studio.inviteCode });
	const joined = await summary();
	expect.assert(joined);
	expect(joined).toMatchObject({
		name: "Orchard",
		logo: url,
		canManageWorkspace: false,
	});
	expect((await api.workspaces.list()).items).toContainEqual({
		id: organizationId,
		slug: "studio",
		name: "Orchard",
		logo: url,
	});
	const response = await read(url);
	expect(response.headers.get("Content-Type")).toBe("image/png");
	expect(new Uint8Array(await response.arrayBuffer())).toEqual(png);
	await expect(rename("Forbidden")).rejects.toMatchObject({ status: 403 });
	await expect(logo(png)).rejects.toMatchObject({ status: 403 });
	await expect(logo(null)).rejects.toMatchObject({ status: 403 });
	await api.workspaces.setDefault(other);
	expect((await summary())?.logo).toBeUndefined();
	expect((await read(url)).status).toBe(200);
	await api.workspaces.setDefault({ organizationId });
	await env.CORE_DB.prepare(
		"update organization_member set role = 'admin' where user_id = ? and organization_id = ?",
	)
		.bind(joined.user.id, organizationId)
		.run();
	await rename("Meadow");
	await logo(png);
	const next = (await summary())?.logo;
	expect.assert(next);
	expect((await read(url)).status).toBe(404);
	expect(await stored()).toHaveLength(1);
	client.cookie = owner;
	expect((await summary())?.name).toBe("Meadow");
	await logo(null);
	expect((await read(next)).status).toBe(404);
	expect((await summary())?.logo).toBeUndefined();
	expect(await stored()).toHaveLength(0);
});

test("workspace creation is idempotent, joins select a membership, and switching requires membership", async () => {
	await login("alice");
	const owner = await login("alice", "sign-in");
	const { organizationId: a } = await setup("Alice");
	expect((await setup("Alice")).organizationId).toBe(a);
	const workspace = await summary();
	expect.assert(workspace?.inviteCode);
	expect(workspace.user.email).toBe("alice@example.com");
	expect(workspace.channels.map((c) => c.slug)).toEqual(["general"]);
	const create = () =>
		api.channels.create({ organizationId: a, name: "New Project" });
	expect(await create()).toEqual({ slug: "new-project" });
	await expect(create()).rejects.toMatchObject({ status: 409 });
	await login("bob");
	const { organizationId: b } = await setup("Bob");
	await expect(
		api.workspaces.setDefault({ organizationId: a }),
	).rejects.toMatchObject({ status: 404 });
	await expect(create()).rejects.toMatchObject({ status: 404 });
	for (let i = 0; i < 2; i++)
		await api.workspaces.join({ inviteCode: workspace.inviteCode });
	const joined = await summary();
	expect(joined?.user.email).toBe("bob@example.com");
	expect(joined?.id).toBe(a);
	expect(joined?.inviteCode).toBeNull();
	expect((await api.workspaces.list()).items).toHaveLength(2);
	expect(joined?.channels.map((c) => c.slug)).toContain("new-project");
	await expect(create()).rejects.toMatchObject({ status: 403 });
	await api.workspaces.setDefault({ organizationId: b });
	expect((await summary())?.id).toBe(b);
	client.cookie = owner;
	const core = getCoreDb(env);
	expect(await core.select().from(organization)).toHaveLength(2);
	expect(await core.select().from(organizationMember)).toHaveLength(3);
	expect(
		await workspaceDb(b)
			.prepare("select organization_id from workspace_identity")
			.first("organization_id"),
	).toBe(b);
});

test("concurrent creators each get their own workspace", async () => {
	await login("first");
	const first = await createRequestContext(
		new Headers({ cookie: client.cookie }),
	);
	await login("second");
	const second = await createRequestContext(
		new Headers({ cookie: client.cookie }),
	);
	const [a, b] = await Promise.all([
		provisionWorkspace(first, { name: "Workspace 0" }),
		provisionWorkspace(second, { name: "Workspace 1" }),
	]);
	expect(a.id).not.toEqual(b.id);
	for (const id of [a.id, b.id])
		expect(
			await workspaceDb(id)
				.prepare("select organization_id from workspace_identity")
				.first("organization_id"),
		).toBe(id);
});

test("a retry after failed core activation reuses committed workspace data", async () => {
	await login("activation");
	await env.CORE_DB.prepare(
		"CREATE TRIGGER fail_activation BEFORE INSERT ON organization_member BEGIN SELECT RAISE(ABORT,'simulate failure'); END",
	).run();
	await expect(setup("Original")).rejects.toThrow();
	expect(await summary()).toBeNull();
	expect(await getCoreDb(env).select().from(organization)).toMatchObject([
		{ state: "provisioning" },
	]);
	await env.CORE_DB.prepare("DROP TRIGGER fail_activation").run();
	await setup("Duplicate");
	const resumed = await summary();
	expect(resumed?.name).toBe("Original");
	expect(resumed?.channels).toMatchObject([{ name: "general" }]);
});

test("a failed workspace setup keeps the reservation and resumes on retry", async () => {
	const { Workspace } = await import("#/engine/object.ts");
	vi.spyOn(Workspace.prototype, "initialize").mockRejectedValueOnce(
		new Error("simulate failure"),
	);
	await login("recover");
	await expect(setup("RETRY1")).rejects.toThrow();
	expect(await summary()).toBeNull();
	expect(await getCoreDb(env).select().from(organization)).toMatchObject([
		{ state: "provisioning" },
	]);
	const { organizationId } = await setup("RETRY1");
	expect(await getCoreDb(env).select().from(organization)).toMatchObject([
		{ id: organizationId, state: "active" },
	]);
	expect((await summary())?.channels).toMatchObject([{ name: "general" }]);
});

test("workspace creation keeps a chosen URL and rejects taken or reserved ones", async () => {
	await login("alice");
	expect(
		await api.workspaces.create({ name: "Alice", slug: "alice-co" }),
	).toMatchObject({ slug: "alice-co" });
	await login("bob");
	await expect(
		api.workspaces.create({ name: "Bob", slug: "alice-co" }),
	).rejects.toMatchObject({ code: "WORKSPACE_SLUG_TAKEN", status: 409 });
	await expect(
		api.workspaces.create({ name: "Bob", slug: "onboarding" }),
	).rejects.toMatchObject({ status: 400 });
	expect(
		await api.workspaces.create({ name: "Bob", slug: "bob-co" }),
	).toMatchObject({ slug: "bob-co" });
});
