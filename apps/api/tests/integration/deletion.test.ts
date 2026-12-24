import { expect, test } from "vitest";
import { getCoreDb } from "#/db/client.ts";
import { session } from "#/db/schema/core.ts";
import type { WorkspaceStub } from "#/engine/client.ts";
import {
	api,
	client,
	env,
	itemAt,
	login,
	setup,
	summary,
	workspaceDb,
} from "./fixtures.ts";

const stored = async (prefix = "") =>
	((await env.ATTACHMENTS?.list({ prefix }))?.objects ?? []).map(
		(object) => object.key,
	);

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
	await expect(
		workspaceDb(data.organizationId)
			.prepare("select * from organization_channel")
			.all(),
	).rejects.toThrow(/no such table/);

	client.cookie = bob;
	expect((await summary())?.id).toBe(own.organizationId);

	client.cookie = owner;
	const again = await setup("Studio Two");
	expect(again.organizationId).not.toBe(data.organizationId);
	expect((await summary())?.channels).toMatchObject([{ slug: "general" }]);
});

test("a workspace object only serves the workspace it was created for", async () => {
	await login("first");
	const first = await setup("First");
	const own = await summary();
	expect.assert(own);
	await login("second");
	const second = await setup("Second");
	const other = await summary();
	expect.assert(other);
	const stub = env.WORKSPACES?.getByName(
		first.organizationId,
	) as unknown as WorkspaceStub;
	const caller = {
		workspace: { ...other, memberId: "m", memberRole: "owner" as const },
		user: { id: "u", name: "Second", email: "second@example.com" },
	};
	await expect(
		stub.execute(caller as never, "workspaces.channels", undefined),
	).resolves.toMatchObject({
		ok: false,
		error: { code: "WORKSPACE_UNAVAILABLE" },
	});
	await expect(stub.initialize(second.organizationId, "u")).rejects.toThrow();
	expect(own.id).toBe(first.organizationId);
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
	const { account } = await import("#/db/schema/core.ts");
	await core.delete(account);
	await core.update(session).set({ createdAt: new Date(0) });
	await expect(api.account.remove({})).rejects.toMatchObject({
		code: "REAUTH_REQUIRED",
	});
	await core.update(session).set({ createdAt: new Date() });
	await api.account.remove({});
	expect(await api.session.get()).toBeNull();
});
