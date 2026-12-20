import { expect, test, vi } from "vitest";
import { bindWorkspace, getCoreDb } from "#/db/index.ts";
import {
	organizationChannel,
	workspaceIdentity,
} from "#/db/schema/workspace.ts";
import { organization, session } from "#/db/schema.ts";
import {
	api,
	background,
	client,
	env,
	itemAt,
	login,
	setup,
	summary,
} from "./fixtures.ts";

const stored = async (prefix = "") =>
	((await env.ATTACHMENTS?.list({ prefix }))?.objects ?? []).map(
		(object) => object.key,
	);

test("invitations are emailed through Resend when configured", async () => {
	env.RESEND_API_KEY = "re_test";
	env.EMAIL_FROM = "TownSqr <hello@townsqr.test>";
	const fetch = vi
		.spyOn(globalThis, "fetch")
		.mockImplementation(async () => new Response("{}", { status: 200 }));
	await login("owner");
	const data = await setup("Studio");
	await Promise.all(background);
	fetch.mockClear();
	const result = await api.members.invite({
		...data,
		emails: [
			"Ana@example.com",
			"ana@example.com",
			"owner@example.com",
			"kai@example.com",
		],
	});
	expect(result.alreadyMembers).toEqual(["owner@example.com"]);
	expect(result.invitations).toEqual([
		{ email: "ana@example.com", code: expect.any(String), emailed: true },
		{ email: "kai@example.com", code: expect.any(String), emailed: true },
	]);
	expect(fetch).toHaveBeenCalledTimes(2);
	const [url, init] = itemAt(fetch.mock.calls);
	expect(url).toBe("https://api.resend.com/emails");
	expect(init?.headers).toMatchObject({ Authorization: "Bearer re_test" });
	const body = JSON.parse(String(init?.body));
	expect(body).toMatchObject({
		from: env.EMAIL_FROM,
		to: ["ana@example.com"],
		reply_to: "owner@example.com",
		subject: "owner invited you to Studio on TownSqr",
	});
	expect(body.text).toContain(
		`http://localhost:3000/join/${itemAt(result.invitations).code}`,
	);

	fetch.mockImplementation(async () => new Response("down", { status: 500 }));
	vi.spyOn(console, "warn").mockImplementation(() => {});
	const failed = await api.members.invite({
		...data,
		emails: ["lee@example.com"],
	});
	expect(failed.invitations).toMatchObject([{ emailed: false }]);
	expect((await api.members.access(data)).invitations).toHaveLength(3);
});

test("only the owner deletes a workspace, which removes its data and moves members elsewhere", async () => {
	const owner = await login("owner");
	const data = await setup("Studio");
	const studio = await summary();
	expect.assert(studio?.inviteCode);
	await api.posts.create({
		organizationId: data.organizationId,
		body: "Plans",
		target: { kind: "channel", channelId: itemAt(studio.channels).id },
		files: [new File(["notes"], "notes.txt", { type: "text/plain" })],
	});
	expect(await stored(`${data.organizationId}/`)).toHaveLength(1);

	const bob = await login("bob");
	const own = await setup("Bob's place");
	await api.workspaces.join({ inviteCode: studio.inviteCode });
	expect((await summary())?.id).toBe(data.organizationId);
	await expect(api.workspaces.remove(data)).rejects.toMatchObject({
		status: 403,
	});

	client.cookie = owner;
	await api.workspaces.remove(data);
	expect(await api.workspaces.list()).toEqual({ items: [], defaultSlug: null });
	await expect(api.workspaces.remove(data)).rejects.toMatchObject({
		status: 404,
	});
	expect(await stored(`${data.organizationId}/`)).toEqual([]);
	const tenant = bindWorkspace(env, "WORKSPACE_DB_001");
	expect(await tenant.select().from(workspaceIdentity)).toEqual([]);
	expect(await tenant.select().from(organizationChannel)).toEqual([]);

	client.cookie = bob;
	expect((await summary())?.id).toBe(own.organizationId);

	client.cookie = owner;
	const again = await setup("Studio Two");
	expect(again.organizationId).not.toBe(data.organizationId);
	expect((await summary())?.channels).toMatchObject([{ slug: "general" }]);
});

test("provisioning reclaims a database left behind by an unfinished deletion", async () => {
	const tenant = bindWorkspace(env, "WORKSPACE_DB_001");
	await tenant.insert(workspaceIdentity).values({ organizationId: "gone" });
	await login("owner");
	const data = await setup("Studio");
	expect(await tenant.select().from(workspaceIdentity)).toEqual([
		{ slot: 1, organizationId: data.organizationId },
	]);

	await login("second");
	const core = getCoreDb(env);
	const [assigned] = await core
		.select({ id: organization.id })
		.from(organization);
	expect(assigned?.id).toBe(data.organizationId);
	await expect(setup("Elsewhere")).resolves.toMatchObject({
		slug: "elsewhere",
	});
});

test("account deletion requires the password, refuses workspace owners and leaves other workspaces intact", async () => {
	const owner = await login("owner");
	const data = await setup("Studio");
	const studio = await summary();
	expect.assert(studio?.inviteCode);
	await expect(api.account.remove({})).rejects.toMatchObject({
		code: "ACCOUNT_OWNS_WORKSPACES",
	});
	expect((await api.account.get()).ownedWorkspaces).toEqual([
		{ slug: "studio", name: "Studio" },
	]);

	await login("bob");
	await api.workspaces.join({ inviteCode: studio.inviteCode });
	await api.account.setAvatar({
		photo: new File(
			[new Uint8Array([255, 216, 255, 224, 0, 2, 255, 217])],
			"photo.jpg",
			{ type: "image/jpeg" },
		),
	});
	expect(await stored("avatars/")).toHaveLength(1);
	expect((await api.account.get()).ownedWorkspaces).toEqual([]);
	await expect(api.account.remove({})).rejects.toMatchObject({
		code: "PASSWORD_INCORRECT",
	});
	await expect(
		api.account.remove({ password: "wrong-passphrase" }),
	).rejects.toMatchObject({ code: "PASSWORD_INCORRECT" });
	await api.account.remove({ password: "example-passphrase" });
	expect(await api.session.get()).toBeNull();
	expect(await stored("avatars/")).toEqual([]);
	expect(await getCoreDb(env).select().from(session)).toHaveLength(1);

	client.cookie = owner;
	expect(
		(await api.members.access(data)).members.map(({ email }) => email),
	).toEqual(["owner@example.com"]);
	await login("bob");
	expect(await api.workspaces.list()).toEqual({ items: [], defaultSlug: null });
});

test("accounts without a password need a recent sign-in to delete", async () => {
	await login("google");
	const core = getCoreDb(env);
	const { account } = await import("#/db/schema.ts");
	await core.delete(account);
	await core.update(session).set({ createdAt: new Date(0) });
	await expect(api.account.remove({})).rejects.toMatchObject({
		code: "REAUTH_REQUIRED",
	});
	await core.update(session).set({ createdAt: new Date() });
	await api.account.remove({});
	expect(await api.session.get()).toBeNull();
});
