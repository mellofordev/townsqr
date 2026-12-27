import { expect, test } from "vitest";
import { getCoreDb } from "#/db/client.ts";
import { organizationMember } from "#/db/schema/core.ts";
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

test("the workspace card edits one grant at a time and only on restricted channels", async () => {
	const owner = await login("owner");
	const data = await setup("Studio");
	const workspace = await summary();
	expect.assert(workspace?.inviteCode);
	const channel = { ...data, channelId: itemAt(workspace.channels).id };
	const invite = { inviteCode: workspace.inviteCode };
	const bob = await login("bob");
	const other = await setup("Other");
	const foreign = itemAt((await api.members.access(other)).members);
	await api.workspaces.join(invite);
	await login("jay");
	await api.workspaces.join(invite);
	client.cookie = owner;
	const roster = async () => (await api.members.access(data)).members;
	const members = await roster();
	const manager = members.find((m) => m.automatic);
	const [first, second] = members.filter((m) => !m.automatic);
	expect.assert(first && second && manager);
	const grant = (memberId: string, granted = true) =>
		api.channels.setMemberAccess({ ...channel, memberId, granted });
	await expect(grant(first.id)).rejects.toMatchObject({ status: 409 });
	await api.channels.updateAccess({ ...channel, restricted: true });
	await expect(grant(manager.id)).rejects.toMatchObject({ status: 403 });
	await expect(grant(foreign.id)).rejects.toMatchObject({ status: 403 });
	client.cookie = bob;
	await expect(grant(first.id)).rejects.toMatchObject({ status: 403 });
	client.cookie = owner;
	await grant(first.id);
	await grant(second.id);
	// A second manager selecting Restricted from a stale menu must not revoke either member.
	await api.channels.updateAccess({ ...channel, restricted: true });
	const selected = async () =>
		(await roster())
			.filter((m) => m.channelIds.includes(channel.channelId))
			.map((m) => m.id);
	expect(await selected()).toEqual([first.id, second.id]);
	await grant(first.id, false);
	expect(await selected()).toEqual([second.id]);
	await api.channels.updateAccess({ ...channel, restricted: false });
	await expect(grant(first.id)).rejects.toMatchObject({ status: 409 });
	expect(await selected()).toEqual([]);
});

test("channel settings and grants are scoped to managers and current workspace members", async () => {
	const owner = await login("owner");
	const { organizationId } = await setup("Studio");
	await api.channels.create({ organizationId, name: "Support" });
	const studio = await summary();
	expect.assert(studio?.inviteCode);
	const general = studio.channels.find((channel) => channel.slug === "general");
	const support = studio.channels.find((channel) => channel.slug === "support");
	expect.assert(general && support);
	const channelId = support.id;
	const data = { organizationId, channelId };
	const access = () => api.channels.access(data);
	const restrict = (grant: string[]) =>
		api.channels.updateAccess({
			...data,
			wasRestricted: false,
			grant,
			revoke: [],
		});
	const rename = (name: string) => api.channels.rename({ ...data, name });
	await expect(rename("General")).rejects.toMatchObject({ status: 409 });
	await expect(rename("   ")).rejects.toThrow();
	expect(await rename("  Project   team ")).toEqual({ slug: "project-team" });
	expect((await summary())?.channels).toContainEqual({
		id: support.id,
		name: "Project team",
		slug: "project-team",
		restricted: false,
		icon: null,
	});
	const rocket = { kind: "emoji", id: "1f680" } as const;
	await api.channels.setIcon({ ...data, icon: rocket });
	expect(
		(await summary())?.channels.find((channel) => channel.id === channelId)
			?.icon,
	).toEqual(rocket);
	const icon = { kind: "icon", name: "megaphone", color: "blue" } as const;
	await api.channels.setIcon({ ...data, icon });
	await expect(
		api.channels.setIcon({ ...data, icon: { kind: "emoji", id: "<svg>" } }),
	).rejects.toThrow();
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
	await api.workspaces.join({ inviteCode: studio.inviteCode });
	await expect(access()).rejects.toMatchObject({ status: 403 });
	await expect(
		api.channels.setIcon({ ...data, icon: null }),
	).rejects.toMatchObject({ status: 403 });
	await expect(restrict([])).rejects.toMatchObject({ status: 403 });
	await expect(rename("Changed")).rejects.toMatchObject({ status: 403 });
	const write = () =>
		api.posts.create({
			organizationId,
			target: { kind: "channel", channelId },
			body: "Draft",
		});
	const root = await write();
	const reply = () =>
		api.posts.create({
			organizationId,
			target: { kind: "reply", parentId: root },
			body: "Reply",
		});
	const react = (active: boolean) =>
		api.posts.react({ organizationId, postId: root, emoji: "👍", active });
	await react(true);
	const all = () =>
		api.posts.feed({ organizationId, channelId: null, before: null });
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
	await api.channels.updateAccess({
		...data,
		wasRestricted: true,
		grant: [],
		revoke: [selected.id],
	});
	client.cookie = member;
	expect((await summary())?.channels).toEqual([general]);
	expect((await all()).posts).toEqual([]);
	for (const scope of [{ channelId }, { channelId: null, postId: root }]) {
		expect(
			(await api.posts.feed({ organizationId, ...scope, before: null })).posts,
		).toEqual([]);
	}
	await expect(write()).rejects.toMatchObject({ status: 404 });
	await expect(reply()).rejects.toMatchObject({ status: 404 });
	await expect(react(true)).rejects.toMatchObject({ status: 404 });
	await react(false);
	await expect(
		api.posts.remove({ organizationId, postId: root }),
	).rejects.toMatchObject({ status: 404 });
	client.cookie = owner;
	expect((await all()).posts[0]?.reactions[0]?.count).toBe(1);
	await api.channels.updateAccess({ ...data, restricted: false });
	client.cookie = member;
	expect((await all()).posts).toHaveLength(2);
});

test("only admins and owners can delete channels and deletion is scoped to one channel", async () => {
	const owner = await login("jules");
	const { organizationId } = await setup("Studio");
	await api.channels.create({ organizationId, name: "Support" });
	const workspace = await summary();
	expect.assert(workspace?.inviteCode);
	const [general, support] = workspace.channels;
	expect.assert(general && support);
	const remove = (channelId: string) =>
		api.channels.remove({ organizationId, channelId });
	const post = (channelId: string) =>
		api.posts.create({
			organizationId,
			target: { kind: "channel", channelId },
			body: "Question",
		});
	const keep = await post(general.id);
	const root = await post(support.id);
	const member = await login("sam");
	await expect(remove(support.id)).rejects.toMatchObject({ status: 404 });
	await api.workspaces.join({ inviteCode: workspace.inviteCode });
	await expect(remove(support.id)).rejects.toMatchObject({ status: 403 });
	const comment = await api.posts.create({
		organizationId,
		body: "Answer",
		target: { kind: "reply", parentId: root },
	});
	await api.posts.react({
		organizationId,
		postId: comment,
		emoji: "👍",
		active: true,
	});
	const session = await summary();
	expect.assert(session);
	await env.CORE_DB.prepare(
		"update organization_member set role = 'admin' where user_id = ? and organization_id = ?",
	)
		.bind(session.user.id, organizationId)
		.run();
	client.cookie = member;
	await remove(support.id);
	await expect(remove(support.id)).rejects.toMatchObject({ status: 404 });
	expect((await summary())?.channels).toEqual([general]);
	expect(
		(
			await api.posts.feed({ organizationId, channelId: null, before: null })
		).posts.map((p) => p.id),
	).toEqual([keep]);
	expect(
		await workspaceDb()
			.prepare("select count(*) as n from reaction")
			.first("n"),
	).toBe(0);
	client.cookie = owner;
	await remove(general.id);
	expect((await summary())?.channels).toEqual([]);
	await api.channels.create({ organizationId, name: "New channel" });
	expect((await summary())?.channels).toHaveLength(1);
});

test("a stale full settings save cannot silently reverse a card edit", async () => {
	const owner = await login("owner");
	const data = await setup("Studio");
	const workspace = await summary();
	expect.assert(workspace?.inviteCode);
	const channel = { ...data, channelId: itemAt(workspace.channels).id };
	for (const name of ["bea", "jay"]) {
		await login(name);
		await api.workspaces.join({ inviteCode: workspace.inviteCode });
	}
	client.cookie = owner;
	const selected = async () =>
		(await api.channels.access(channel)).members
			.filter((m) => m.selected)
			.map((m) => m.name);
	const roster = (await api.channels.access(channel)).members;
	const [bea, jay] = roster.filter((m) => !m.automatic);
	expect.assert(bea && jay);
	await api.channels.updateAccess({
		...channel,
		wasRestricted: false,
		grant: [bea.id],
		revoke: [],
	});
	const draft = {
		...channel,
		wasRestricted: true,
		grant: [jay.id],
		revoke: [],
	};
	await api.channels.setMemberAccess({
		...channel,
		memberId: bea.id,
		granted: false,
	});
	expect(await selected()).toEqual([]);
	await api.channels.updateAccess(draft);
	expect(await selected()).toEqual([jay.name]);

	// A second settings draft must also preserve grants added since it opened.
	await api.channels.setMemberAccess({
		...channel,
		memberId: bea.id,
		granted: true,
	});
	await api.channels.updateAccess({ ...draft, grant: [], revoke: [jay.id] });
	expect(await selected()).toEqual([bea.name]);

	// A stale draft cannot add grants or re-restrict an opened channel.
	await api.channels.updateAccess({ ...channel, restricted: false });
	await expect(api.channels.updateAccess(draft)).rejects.toMatchObject({
		code: "CHANNEL_ACCESS_CONFLICT",
		status: 409,
	});
	expect((await api.channels.access(channel)).restricted).toBe(false);
	expect(await selected()).toEqual([]);
});
