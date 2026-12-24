import { serverEvent } from "@townsqr/contract/sync";
import { expect, test, vi } from "vitest";
import { newPostId } from "#/core/ids.ts";
import {
	api,
	client,
	enableRoom,
	env,
	login,
	setup,
	socketRequest,
	summary,
	watchWorkspace,
} from "./fixtures.ts";

test("Town messages, live updates and video signals are limited to authorized channels", async () => {
	const { upgrade } = await import("#/modules/realtime/gateway.ts");
	await enableRoom();
	const owner = await login("room-owner");
	const { organizationId } = await setup("Live");
	await api.channels.create({ organizationId, name: "Other" });
	const team = await summary();
	expect.assert(team?.inviteCode);
	const [general, other] = team.channels;
	expect.assert(general && other);
	const open = async (cookie: string, channel = general) => {
		const ticketed = await socketRequest(cookie, organizationId, channel.id);
		ticketed.headers.set("X-Viewer", "spoof");
		return upgrade(ticketed, env);
	};
	const connect = async (cookie: string, channel = general) => {
		const response = await open(cookie, channel);
		expect(response.status).toBe(101);
		const ws = (response as import("miniflare").Response).webSocket;
		expect.assert(ws);
		const events: import("@townsqr/contract/sync").ServerEvent[] = [];
		const closed = vi.fn();
		ws.addEventListener("close", (event) => closed(event.code));
		ws.addEventListener("message", (event) =>
			events.push(serverEvent.parse(JSON.parse(String(event.data)))),
		);
		ws.accept();
		const send = (payload: object) => ws.send(JSON.stringify(payload));
		return { ws, events, send, closed };
	};
	await expect(open("")).rejects.toMatchObject({ status: 401 });
	const forged = new URL((await socketRequest(owner, organizationId)).url);
	forged.searchParams.set(
		"ticket",
		`${forged.searchParams.get("ticket")?.split(".")[0]}.forged`,
	);
	expect(
		(
			await upgrade(
				new Request(forged, { headers: { Upgrade: "websocket" } }),
				env,
			)
		).status,
	).toBe(401);
	const guest = await login("room-guest");
	await expect(open(guest)).rejects.toMatchObject({ status: 404 });
	await api.workspaces.join({ inviteCode: team.inviteCode });
	const a = await connect(owner);
	const b = await connect(guest);
	const outside = await connect(owner, other);
	const watcher = await watchWorkspace(owner, organizationId, {
		channelId: general.id,
	});
	const publishPost = () =>
		api.posts.create({
			organizationId,
			target: { kind: "channel", channelId: general.id },
			body: "Text stays in D1",
		});
	const root = await publishPost();
	const reply = await api.posts.create({
		organizationId,
		target: { kind: "reply", parentId: root },
		body: "Synchronized comment",
	});
	for (const active of [true, false]) {
		await api.posts.react({
			organizationId,
			postId: root,
			emoji: "👍",
			active,
		});
	}
	await api.posts.remove({ organizationId, postId: reply });
	await vi.waitFor(() => expect(watcher.changes()).toHaveLength(5));
	expect(watcher.changes()).toMatchObject([
		{ kind: "post.created", post: { id: root, body: "Text stays in D1" } },
		{ kind: "post.created", post: { id: reply, parentId: root } },
		{ kind: "reaction.changed", postId: root, count: 1 },
		{ kind: "reaction.changed", postId: root, count: 0 },
		{ kind: "post.deleted", postId: reply, removed: [reply] },
	]);
	const latestTown = (socket: typeof a) =>
		socket.events.filter((event) => event.type === "town").at(-1);
	const messages = async () =>
		(
			await api.posts.feed({
				organizationId,
				channelId: general.id,
				before: null,
			})
		).posts.filter((post) => post.town !== undefined);
	a.send({ type: "start", name: "spoof" });
	await vi.waitFor(() =>
		expect(latestTown(b)).toMatchObject({
			type: "town",
			count: 1,
			peers: [],
			self: null,
		}),
	);
	const postId = latestTown(b)?.postId;
	expect.assert(postId);
	expect(await messages()).toMatchObject([
		{
			id: postId,
			authorName: "room-owner",
			town: { status: "live", count: 1 },
		},
	]);
	b.send({ type: "start" });
	await vi.waitFor(() =>
		expect(b.events).toContainEqual(
			expect.objectContaining({
				type: "denied",
				reason: expect.stringContaining("already live"),
			}),
		),
	);
	expect(await messages()).toHaveLength(1);
	b.send({ type: "join", postId: newPostId() });
	await vi.waitFor(() =>
		expect(b.events).toContainEqual({
			type: "denied",
			reason: "This Town has ended.",
		}),
	);
	b.send({ type: "join", postId });
	await vi.waitFor(() =>
		expect(latestTown(a)).toMatchObject({ type: "town", count: 2 }),
	);
	const roster = latestTown(a);
	expect.assert(roster?.type === "town");
	expect(await messages()).toMatchObject([
		{ id: postId, town: { status: "live", count: 2 } },
	]);
	const peer = roster.peers.find((p) => p.name === "room-guest");
	expect.assert(peer);
	const signal = { type: "offer", sdp: "test offer" };
	a.send({ type: "signal", to: peer.id, signal, from: "spoof" });
	await vi.waitFor(() =>
		expect(b.events).toContainEqual({
			type: "signal",
			from: roster.self,
			signal,
		}),
	);
	b.send({ type: "video", source: "camera", enabled: true });
	b.send({ type: "video", source: "screen", enabled: true });
	b.send({ type: "mute", muted: true });
	await vi.waitFor(() =>
		expect(latestTown(a)).toMatchObject({
			peers: expect.arrayContaining([
				expect.objectContaining({
					id: peer.id,
					muted: true,
					camera: true,
					screen: true,
				}),
			]),
		}),
	);
	expect(outside.events).toEqual([
		{
			type: "town",
			channelId: other.id,
			count: 0,
			postId: null,
			self: null,
			peers: [],
		},
	]);
	expect(a.events.some((event) => event.type === "change")).toBe(false);
	expect(watcher.changes()).toContainEqual({
		kind: "town.changed",
		postId,
		channelId: general.id,
		count: 2,
	});
	expect(
		watcher.events.filter((event) => event.type === "town").at(-1),
	).toMatchObject({
		postId,
		count: 2,
		self: null,
	});
	a.events.length = 0;
	client.cookie = owner;
	await api.channels.updateAccess({
		organizationId,
		channelId: general.id,
		restricted: true,
	});
	await vi.waitFor(() => expect(b.closed).toHaveBeenCalledWith(4003));
	expect((await open(guest)).status).toBe(404);
	await vi.waitFor(() =>
		expect(a.events).toContainEqual(
			expect.objectContaining({
				type: "town",
				count: 1,
				peers: [expect.objectContaining({ name: "room-owner" })],
			}),
		),
	);
	a.send({ type: "leave" });
	await vi.waitFor(() => expect(latestTown(a)?.count).toBe(0));
	expect(await messages()).toMatchObject([
		{ id: postId, town: { status: "ended" } },
	]);
	a.send({ type: "join", postId });
	await vi.waitFor(() =>
		expect(a.events).toContainEqual({
			type: "denied",
			reason: "This Town has ended.",
		}),
	);
	a.send({ type: "start" });
	await vi.waitFor(() => expect(latestTown(a)?.count).toBe(1));
	expect(latestTown(a)?.postId).not.toBe(postId);
	expect(await messages()).toHaveLength(2);
	a.send({ type: "feed.changed" });
	await vi.waitFor(() => expect(a.closed).toHaveBeenCalledWith(1008));
	// An existing manager socket must lose its cached permission on demotion.
	const guestMember = (
		await api.members.access({ organizationId })
	).members.find((m) => m.role === "member");
	expect.assert(guestMember);
	const target = { organizationId, memberId: guestMember.id };
	await api.members.changeRole({ ...target, role: "admin" });
	const manager = await connect(guest);
	manager.send({ type: "start" });
	await vi.waitFor(() => expect(latestTown(manager)?.count).toBe(1));
	await api.members.changeRole({ ...target, role: "member" });
	await vi.waitFor(() => expect(manager.closed).toHaveBeenCalledWith(4003));
	expect((await open(guest)).status).toBe(404);
	const otherSocket = await connect(guest, other);
	otherSocket.send({ type: "start" });
	await vi.waitFor(() => expect(latestTown(otherSocket)?.count).toBe(1));
	await api.members.changeRole({ ...target, role: "admin" });
	await api.members.changeRole({ ...target, role: "member" });
	expect(otherSocket.closed).not.toHaveBeenCalled();
	await api.members.remove(target);
	await vi.waitFor(() => expect(otherSocket.closed).toHaveBeenCalledWith(4003));
	expect(otherSocket.events).toContainEqual({ type: "workspace.removed" });
	expect(outside.events).not.toContainEqual({ type: "workspace.removed" });
	await expect(open(guest, other)).rejects.toMatchObject({ status: 404 });
	outside.ws.close();
});
