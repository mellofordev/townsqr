import { expect, test } from "vitest";
import { getCoreDb } from "#/db/client.ts";
import { workspaceInvitation } from "#/db/schema/core.ts";
import { api, client, env, itemAt, login, setup, summary } from "./fixtures.ts";

test("personal invites require the matching account, work once and respect revocation and expiry", async () => {
	const owner = await login("owner");
	const data = await setup("Studio");
	const access = () => api.members.access(data);
	const send = (email = "bob@example.com") =>
		api.members.invite({ ...data, emails: [email] });
	const invite = async (email?: string) =>
		itemAt((await send(email)).invitations);
	const alreadyMember = async (email: string) =>
		expect(await send(email)).toEqual({
			invitations: [],
			alreadyMembers: [email],
		});
	const join = (inviteCode: string) => api.workspaces.join({ inviteCode });
	await alreadyMember("owner@example.com");
	const first = await invite(" Bob@EXAMPLE.com ");
	expect(first).toMatchObject({ email: "bob@example.com", emailed: false });
	const pending = itemAt((await access()).invitations);
	expect(pending).toMatchObject({ email: "bob@example.com", code: first.code });
	expect(await invite()).toMatchObject({ code: first.code, emailed: false });
	expect((await access()).invitations).toHaveLength(1);
	await expect(join(first.code)).rejects.toMatchObject({ status: 404 });
	await login("outsider");
	const other = await setup("Other");
	await expect(access()).rejects.toMatchObject({ status: 404 });
	await expect(
		api.members.revokeInvitation({ ...other, invitationId: pending.id }),
	).rejects.toMatchObject({ status: 404 });
	client.cookie = owner;
	await api.members.revokeInvitation({ ...data, invitationId: pending.id });
	const expired = await invite();
	await getCoreDb(env)
		.update(workspaceInvitation)
		.set({ expiresAt: new Date(0) });
	expect((await access()).invitations).toHaveLength(0);
	const current = await invite();
	await api.members.changeSharedInvite({ ...data, action: "disable" });
	await login("bob");
	for (const code of [first.code, expired.code])
		await expect(join(code)).rejects.toMatchObject({ status: 404 });
	expect(await summary()).toBeNull();
	await join(current.code.toLowerCase());
	expect(await summary()).toMatchObject({
		id: data.organizationId,
		role: "member",
	});
	await expect(join(current.code)).rejects.toMatchObject({ status: 404 });
	await expect(access()).rejects.toMatchObject({ status: 403 });
	await expect(send("another@example.com")).rejects.toMatchObject({
		status: 403,
	});
	await expect(
		api.members.changeSharedInvite({ ...data, action: "enable" }),
	).rejects.toMatchObject({ status: 403 });
	client.cookie = owner;
	expect((await access()).invitations).toHaveLength(0);
	await alreadyMember("bob@example.com");
});

test("shared links rotate, stay revoked after re-enabling and resolve pending invites on join", async () => {
	const owner = await login("owner");
	const data = await setup("Studio");
	const change = (action: "reset" | "enable" | "disable") =>
		api.members.changeSharedInvite({ ...data, action });
	const first = await summary();
	expect.assert(first?.inviteCode);
	await change("reset");
	const second = await summary();
	expect.assert(second?.inviteCode);
	await change("disable");
	expect((await summary())?.inviteCode).toBeNull();
	await expect(change("reset")).rejects.toMatchObject({ status: 409 });
	await change("enable");
	const third = await summary();
	expect.assert(third?.inviteCode);
	const personal = itemAt(
		(await api.members.invite({ ...data, emails: ["bob@example.com"] }))
			.invitations,
	);
	await login("bob");
	const join = (inviteCode: string) => api.workspaces.join({ inviteCode });
	for (const code of [first.inviteCode, second.inviteCode])
		await expect(join(code)).rejects.toMatchObject({ status: 404 });
	await join(third.inviteCode);
	await expect(join(personal.code)).rejects.toMatchObject({ status: 404 });
	client.cookie = owner;
	expect((await api.members.access(data)).invitations).toHaveLength(0);
});

test("only owners can grant and remove admin access within their own workspace", async () => {
	const owner = await login("owner");
	const data = await setup("Studio");
	const workspace = await summary();
	expect.assert(workspace?.inviteCode);
	const channel = { ...data, channelId: itemAt(workspace.channels).id };
	await api.channels.updateAccess({ ...channel, restricted: true });
	const bob = await login("bob");
	const other = await setup("Other");
	const foreign = itemAt((await api.members.access(other)).members);
	await api.workspaces.join({ inviteCode: workspace.inviteCode });
	expect((await summary())?.channels).toHaveLength(0);
	client.cookie = owner;
	const { members } = await api.members.access(data);
	const admin = members.find((m) => m.role === "member");
	const creator = members.find((m) => m.role === "owner");
	expect.assert(admin && creator);
	expect(admin).not.toHaveProperty("userId");
	const role = (memberId: string, role: "admin" | "member") =>
		api.members.changeRole({ ...data, memberId, role });
	await expect(role(creator.id, "member")).rejects.toMatchObject({
		status: 404,
	});
	await expect(role(foreign.id, "admin")).rejects.toMatchObject({
		status: 404,
	});
	await role(admin.id, "admin");
	client.cookie = bob;
	expect((await summary())?.channels).toHaveLength(1);
	expect((await api.members.access(data)).members).toHaveLength(2);
	await expect(role(creator.id, "member")).rejects.toMatchObject({
		status: 403,
	});
	client.cookie = owner;
	await role(admin.id, "member");
	client.cookie = bob;
	expect((await summary())?.channels).toHaveLength(0);
	await expect(role(admin.id, "admin")).rejects.toMatchObject({ status: 403 });
});

test("removal protects the owner, preserves other workspaces and clears restricted access on rejoin", async () => {
	const owner = await login("owner");
	const data = await setup("Studio");
	const workspace = await summary();
	expect.assert(workspace?.inviteCode);
	const bob = await login("bob");
	const other = await setup("Second");
	const join = { inviteCode: workspace.inviteCode };
	await api.workspaces.join(join);
	client.cookie = owner;
	const { members } = await api.members.access(data);
	const creator = members.find((m) => m.role === "owner");
	const member = members.find((m) => m.role === "member");
	expect.assert(member && creator);
	const remove = (memberId: string) =>
		api.members.remove({ ...data, memberId });
	await expect(remove(creator.id)).rejects.toMatchObject({ status: 404 });
	await api.channels.updateAccess({
		...data,
		channelId: itemAt(workspace.channels).id,
		wasRestricted: false,
		grant: [member.id],
		revoke: [],
	});
	await api.members.changeRole({ ...data, memberId: member.id, role: "admin" });
	client.cookie = bob;
	await expect(remove(creator.id)).rejects.toMatchObject({ status: 403 });
	client.cookie = owner;
	await remove(member.id);
	await expect(remove(member.id)).rejects.toMatchObject({ status: 404 });
	client.cookie = bob;
	expect((await summary())?.id).toBe(other.organizationId);
	await expect(api.workspaces.setDefault(data)).rejects.toMatchObject({
		status: 404,
	});
	await api.workspaces.join(join);
	expect(await summary()).toMatchObject({
		role: "member",
		channels: [],
	});
});
