import type { ChannelId, WorkspaceId } from "@townsqr/contract/model";
import { expect, test, vi } from "vitest";
import {
	api,
	client,
	enableRoom,
	login,
	setup,
	summary,
	watchWorkspace,
} from "./fixtures.ts";

async function team() {
	const owner = await login("ada");
	const { organizationId } = await setup("Studio");
	const workspace = await summary();
	expect.assert(workspace?.inviteCode);
	const channelId = workspace.channels[0]?.id as ChannelId;
	const a = await login("ben");
	await api.workspaces.join({ inviteCode: workspace.inviteCode });
	const b = await login("cy");
	await api.workspaces.join({ inviteCode: workspace.inviteCode });
	const others = await api.workspaces.people({ organizationId });
	client.cookie = owner;
	const people = [
		...others,
		...(await api.workspaces.people({ organizationId })),
	];
	const id = (name: string) => {
		const found = people.find((person) => person.name === name)?.memberId;
		expect.assert(found);
		return found;
	};
	return {
		organizationId: organizationId as WorkspaceId,
		channelId,
		cookies: { owner, a, b },
		ids: { owner: id("ada"), a: id("ben"), b: id("cy") },
	};
}

test("mentions, replies and DMs notify the right members and can be marked read", async () => {
	const { organizationId, channelId, cookies, ids } = await team();
	const as = (cookie: string) => {
		client.cookie = cookie;
	};
	const list = () => api.notifications.list({ organizationId, before: null });
	const post = (
		body: string,
		mentions: { memberId: string; name: string }[] = [],
	) =>
		api.posts.create({
			organizationId,
			target: { kind: "channel", channelId },
			body,
			mentions,
		});
	const reply = (parentId: Awaited<ReturnType<typeof post>>, body: string) =>
		api.posts.create({
			organizationId,
			target: { kind: "reply", parentId },
			body,
		});

	as(cookies.owner);
	const root = await post("Hey @ben, take a look", [
		{ memberId: ids.a, name: "ben" },
	]);
	as(cookies.a);
	expect(await list()).toMatchObject({
		unread: 1,
		items: [
			{
				kind: "mention",
				actor: { memberId: ids.owner, name: "ada" },
				channelId,
				postId: root,
				rootId: null,
				preview: "Hey @ben, take a look",
				read: false,
			},
		],
	});
	const answer = await reply(root, "On it");
	as(cookies.b);
	await reply(answer, "Me too");
	await api.dms.send({
		organizationId,
		peerId: ids.a,
		body: "Ping",
		clientId: crypto.randomUUID(),
	});
	await api.dms.send({
		organizationId,
		peerId: null,
		body: "Note to self",
		clientId: crypto.randomUUID(),
	});
	expect((await list()).items).toEqual([]);

	as(cookies.owner);
	expect(await list()).toMatchObject({
		unread: 2,
		items: [
			{ kind: "reply", actor: { name: "cy" }, rootId: root },
			{ kind: "reply", actor: { name: "ben" }, postId: answer, rootId: root },
		],
	});
	as(cookies.a);
	const inbox = await list();
	expect(inbox).toMatchObject({
		unread: 3,
		items: [
			{
				kind: "dm",
				actor: { memberId: ids.b },
				channelId: null,
				preview: "Ping",
			},
			{ kind: "reply", actor: { name: "cy" } },
			{ kind: "mention" },
		],
	});
	await api.notifications.markRead({
		organizationId,
		target: { kind: "dm", peerId: ids.b },
	});
	expect((await list()).unread).toBe(2);
	await api.notifications.markRead({
		organizationId,
		target: { kind: "thread", rootId: root },
	});
	expect(await list()).toMatchObject({
		unread: 0,
		items: [{ read: true }, { read: true }, { read: true }],
	});
	as(cookies.owner);
	await api.notifications.markRead({ organizationId, target: { kind: "all" } });
	expect((await list()).unread).toBe(0);
});

test("channel preferences mute or widen notifications, and deleted posts withdraw them", async () => {
	const { organizationId, channelId, cookies, ids } = await team();
	const list = () => api.notifications.list({ organizationId, before: null });
	const mentionBen = () =>
		api.posts.create({
			organizationId,
			target: { kind: "channel", channelId },
			body: "@ben again",
			mentions: [{ memberId: ids.a, name: "ben" }],
		});

	client.cookie = cookies.a;
	expect(await api.notifications.preferences({ organizationId })).toEqual([]);
	await api.notifications.setPreference({
		organizationId,
		channelId,
		level: "none",
	});
	expect(await api.notifications.preferences({ organizationId })).toEqual([
		{ channelId, level: "none" },
	]);
	client.cookie = cookies.owner;
	await mentionBen();
	client.cookie = cookies.a;
	expect((await list()).items).toEqual([]);

	await api.notifications.setPreference({
		organizationId,
		channelId,
		level: "all",
	});
	client.cookie = cookies.owner;
	const plain = await api.posts.create({
		organizationId,
		target: { kind: "channel", channelId },
		body: "Release notes",
	});
	const tagged = await mentionBen();
	client.cookie = cookies.a;
	expect(await list()).toMatchObject({
		unread: 2,
		items: [
			{ kind: "mention", postId: tagged },
			{ kind: "post", postId: plain },
		],
	});

	await api.notifications.setPreference({
		organizationId,
		channelId,
		level: "mentions",
	});
	expect(await api.notifications.preferences({ organizationId })).toEqual([]);
	await expect(
		api.notifications.setPreference({
			organizationId,
			channelId: "missing" as ChannelId,
			level: "all",
		}),
	).rejects.toMatchObject({ status: 404 });

	client.cookie = cookies.owner;
	await api.posts.remove({ organizationId, postId: tagged });
	client.cookie = cookies.a;
	expect(await list()).toMatchObject({
		unread: 1,
		items: [{ kind: "post", postId: plain }],
	});
});

test("restricted channels hide their notifications from members who lose access", async () => {
	const { organizationId, channelId, cookies, ids } = await team();
	client.cookie = cookies.owner;
	await api.posts.create({
		organizationId,
		target: { kind: "channel", channelId },
		body: "@ben secret plans",
		mentions: [{ memberId: ids.a, name: "ben" }],
	});
	client.cookie = cookies.a;
	expect(
		(await api.notifications.list({ organizationId, before: null })).unread,
	).toBe(1);
	client.cookie = cookies.owner;
	await api.channels.updateAccess({
		organizationId,
		channelId,
		restricted: true,
	});
	client.cookie = cookies.a;
	expect(
		await api.notifications.list({ organizationId, before: null }),
	).toEqual({
		items: [],
		before: null,
		unread: 0,
	});
});

test("notifications and read state reach only the recipient's sockets", async () => {
	await enableRoom();
	const { organizationId, channelId, cookies, ids } = await team();
	const ben = await watchWorkspace(cookies.a, organizationId);
	const cy = await watchWorkspace(cookies.b, organizationId);
	client.cookie = cookies.owner;
	const postId = await api.posts.create({
		organizationId,
		target: { kind: "channel", channelId },
		body: "@ben hello",
		mentions: [{ memberId: ids.a, name: "ben" }],
	});
	const created = await vi.waitFor(() => {
		const found = ben
			.changes()
			.find((change) => change.kind === "notification.created");
		expect.assert(found?.kind === "notification.created");
		return found;
	});
	expect(created).toMatchObject({
		unread: 1,
		notification: { kind: "mention", postId, actor: { memberId: ids.owner } },
	});
	expect(created).not.toHaveProperty("memberId");
	client.cookie = cookies.a;
	await api.notifications.markRead({ organizationId, target: { kind: "all" } });
	await api.notifications.setPreference({
		organizationId,
		channelId,
		level: "all",
	});
	await vi.waitFor(() =>
		expect(
			ben.changes().filter((change) => change.kind !== "post.created"),
		).toMatchObject([
			{ kind: "notification.created" },
			{ kind: "notifications.changed", read: "all", removed: [], unread: 0 },
			{ kind: "notification.preference", channelId, level: "all" },
		]),
	);
	expect(
		cy.changes().filter((change) => change.kind.startsWith("notification")),
	).toEqual([]);
});
