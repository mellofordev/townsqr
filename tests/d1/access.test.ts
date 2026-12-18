import { expect, test } from "vitest";
import { getCoreDb } from "#/db/index.ts";
import { workspaceInvitation } from "#/db/schema.ts";
import { updateChannelAccess } from "#/functions/channel-access.ts";
import { acceptOrganizationInvite } from "#/functions/invites.ts";
import { getWorkspaceSummary, switchWorkspace } from "#/functions/workspace.ts";
import {
	changeMemberRole,
	changeSharedInvite,
	createWorkspaceInvitation,
	getWorkspaceAccess,
	removeWorkspaceMember,
	revokeWorkspaceInvitation,
} from "#/functions/workspace-admin.ts";
import { client, env, itemAt, login, setup } from "./fixtures.ts";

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
	await updateChannelAccess({ data: { ...channel, restricted: true } });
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
			wasRestricted: false,
			grant: [member.id],
			revoke: [],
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
