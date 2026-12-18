import { expect, test, vi } from "vitest";
import { updateChannelAccess } from "#/functions/channel-access.ts";
import { createChannel } from "#/functions/channels.ts";
import { deletePost, getFeed, publish, setReaction } from "#/functions/feed.ts";
import { acceptOrganizationInvite } from "#/functions/invites.ts";
import { getWorkspaceSummary } from "#/functions/workspace.ts";
import {
	changeMemberRole,
	getWorkspaceAccess,
	removeWorkspaceMember,
} from "#/functions/workspace-admin.ts";
import { roomEvent } from "#/types/realtime.ts";
import { client, env, login, mf, setup } from "./fixtures.ts";

test("Town messages, live updates and video signals are limited to authorized channels", async () => {
	const { enableRoom } = await import("./room-worker.ts");
	const { upgrade } = await import("#/server/realtime.ts");
	await enableRoom(mf, env);
	const owner = await login("room-owner");
	const { organizationId } = await setup("Live");
	await createChannel({ data: { organizationId, name: "Other" } });
	const team = await getWorkspaceSummary();
	expect.assert(team?.inviteCode);
	const [general, other] = team.channels;
	expect.assert(general && other);
	const origin = "http://localhost:3000";
	const open = (cookie: string, channel = general, site = origin) =>
		upgrade(
			new Request(
				`${origin}/api/realtime?workspace=${organizationId}&channel=${channel.id}`,
				{
					headers: {
						cookie,
						origin: site,
						Upgrade: "websocket",
						"X-Viewer": "spoof",
					},
				},
			),
			env,
		);
	const connect = async (cookie: string, channel = general) => {
		const response = await open(cookie, channel);
		expect(response.status).toBe(101);
		const ws = (response as import("miniflare").Response).webSocket;
		expect.assert(ws);
		const events: import("#/types/realtime.ts").RoomEvent[] = [];
		const closed = vi.fn();
		ws.addEventListener("close", (event) => closed(event.code));
		ws.addEventListener("message", (event) =>
			events.push(roomEvent.parse(JSON.parse(String(event.data)))),
		);
		ws.accept();
		const send = (payload: object) => ws.send(JSON.stringify(payload));
		return { ws, events, send, closed };
	};
	expect((await open("")).status).toBe(401);
	expect((await open(owner, general, "https://not-town.example")).status).toBe(
		403,
	);
	const guest = await login("room-guest");
	expect((await open(guest)).status).toBe(404);
	await acceptOrganizationInvite({ data: { inviteCode: team.inviteCode } });
	const a = await connect(owner);
	const b = await connect(guest);
	const outside = await connect(owner, other);
	const publishPost = () =>
		publish({
			data: {
				organizationId,
				target: { kind: "channel", channelId: general.id },
				body: "Text stays in D1",
			},
		});
	const root = await publishPost();
	const reply = await publish({
		data: {
			organizationId,
			target: { kind: "reply", parentId: root },
			body: "Synchronized comment",
		},
	});
	for (const active of [true, false]) {
		await setReaction({
			data: { organizationId, postId: root, emoji: "👍", active },
		});
	}
	await deletePost({ data: { organizationId, postId: reply } });
	await vi.waitFor(() =>
		expect(a.events.filter((event) => event.type === "feed.changed")).toEqual(
			Array(5).fill({ type: "feed.changed" }),
		),
	);
	expect(outside.events.some((e) => e.type === "feed.changed")).toBe(false);
	const latestTown = (socket: typeof a) =>
		socket.events.filter((event) => event.type === "town").at(-1);
	const messages = async () =>
		(
			await getFeed({
				data: { organizationId, channelId: general.id, before: null },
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
	b.send({ type: "join", postId: postId + 1 });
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
		{ type: "town", count: 0, postId: null, self: null, peers: [] },
	]);
	a.events.length = 0;
	client.cookie = owner;
	await updateChannelAccess({
		data: { organizationId, channelId: general.id, restricted: true },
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
		await getWorkspaceAccess({ data: { organizationId } })
	).members.find((m) => m.role === "member");
	expect.assert(guestMember);
	const target = { organizationId, memberId: guestMember.id };
	await changeMemberRole({ data: { ...target, role: "admin" } });
	const manager = await connect(guest);
	manager.send({ type: "start" });
	await vi.waitFor(() => expect(latestTown(manager)?.count).toBe(1));
	await changeMemberRole({ data: { ...target, role: "member" } });
	await vi.waitFor(() => expect(manager.closed).toHaveBeenCalledWith(4003));
	expect((await open(guest)).status).toBe(404);
	const otherSocket = await connect(guest, other);
	otherSocket.send({ type: "start" });
	await vi.waitFor(() => expect(latestTown(otherSocket)?.count).toBe(1));
	await changeMemberRole({ data: { ...target, role: "admin" } });
	await changeMemberRole({ data: { ...target, role: "member" } });
	expect(otherSocket.closed).not.toHaveBeenCalled();
	await removeWorkspaceMember({ data: target });
	await vi.waitFor(() => expect(otherSocket.closed).toHaveBeenCalledWith(4003));
	expect(otherSocket.events).toContainEqual({ type: "workspace.removed" });
	expect(outside.events).not.toContainEqual({ type: "workspace.removed" });
	expect((await open(guest, other)).status).toBe(404);
	outside.ws.close();
});
