import { expect, test } from "vitest";
import { getCoreDb } from "#/db/index.ts";
import { organizationMember } from "#/db/schema.ts";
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
import { deletePost, getFeed, publish, setReaction } from "#/functions/feed.ts";
import { acceptOrganizationInvite } from "#/functions/invites.ts";
import { getWorkspaceSummary } from "#/functions/workspace.ts";
import { getWorkspaceAccess } from "#/functions/workspace-admin.ts";
import { client, env, itemAt, login, setup } from "./fixtures.ts";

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
	const restrict = (grant: string[]) =>
		updateChannelAccess({
			data: { ...data, wasRestricted: false, grant, revoke: [] },
		});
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
	await expect(restrict([])).rejects.toMatchObject({ status: 403 });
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
	await expect(restrict([other.id])).rejects.toMatchObject({ status: 403 });
	await restrict([selected.id]);
	expect(
		(await access()).members.find((m) => m.id === selected.id)?.selected,
	).toBe(true);
	client.cookie = member;
	expect(itemAt((await all()).posts).id).toBe(root);
	await reply();
	client.cookie = owner;
	await updateChannelAccess({
		data: { ...data, wasRestricted: true, grant: [], revoke: [selected.id] },
	});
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
	await updateChannelAccess({ data: { ...data, restricted: false } });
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

test("a stale full settings save cannot silently reverse a card edit", async () => {
	const owner = await login("owner");
	const data = await setup("Studio");
	const workspace = await getWorkspaceSummary();
	expect.assert(workspace?.inviteCode);
	const channel = { ...data, channelId: itemAt(workspace.channels).id };
	for (const name of ["bea", "jay"]) {
		await login(name);
		await acceptOrganizationInvite({
			data: { inviteCode: workspace.inviteCode },
		});
	}
	client.cookie = owner;
	const selected = async () =>
		(await getChannelAccess({ data: channel })).members
			.filter((m) => m.selected)
			.map((m) => m.name);
	const roster = (await getChannelAccess({ data: channel })).members;
	const [bea, jay] = roster.filter((m) => !m.automatic);
	expect.assert(bea && jay);
	await updateChannelAccess({
		data: { ...channel, wasRestricted: false, grant: [bea.id], revoke: [] },
	});
	const draft = {
		...channel,
		wasRestricted: true,
		grant: [jay.id],
		revoke: [],
	};
	await setChannelMemberAccess({
		data: { ...channel, memberId: bea.id, granted: false },
	});
	expect(await selected()).toEqual([]);
	await updateChannelAccess({ data: draft });
	expect(await selected()).toEqual([jay.name]);

	// A second settings draft must also preserve grants added since it opened.
	await setChannelMemberAccess({
		data: { ...channel, memberId: bea.id, granted: true },
	});
	await updateChannelAccess({
		data: { ...draft, grant: [], revoke: [jay.id] },
	});
	expect(await selected()).toEqual([bea.name]);

	// A stale draft cannot add grants or re-restrict an opened channel.
	await updateChannelAccess({ data: { ...channel, restricted: false } });
	await expect(updateChannelAccess({ data: draft })).resolves.toEqual({
		status: "conflict",
	});
	expect((await getChannelAccess({ data: channel })).restricted).toBe(false);
	expect(await selected()).toEqual([]);
});
