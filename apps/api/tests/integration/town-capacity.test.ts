import {
	callLimit,
	type RoomEvent,
	roomEvent,
} from "@townsqr/contract/realtime";
import { expect, test, vi } from "vitest";
import {
	api,
	enableRoom,
	env,
	itemAt,
	login,
	mf,
	setup,
	summary,
} from "./fixtures.ts";

test("a 50-person Town rejects concurrent overflow and reuses a vacated seat", async () => {
	const limit = callLimit;
	expect(limit).toBe(50);
	await enableRoom();
	await login("owner");
	const { organizationId } = await setup("Studio");
	const workspace = await summary();
	expect.assert(workspace);
	const channelId = itemAt(workspace.channels).id;
	const db = env.CORE_DB;
	// Seed real memberships and sessions without hashing a password per participant.
	const members = Array.from({ length: limit + 1 }, (_, n) => `person-${n}`);
	const expiresAt = Date.now() + 3600000;
	await db.batch(
		members.flatMap((id) => [
			db
				.prepare("insert into user(id,name,email) values (?,?,?)")
				.bind(id, id, `${id}@example.com`),
			db
				.prepare(
					"insert into organization_member(id,organization_id,user_id) values (?,?,?)",
				)
				.bind(id, organizationId, id),
			db
				.prepare(
					"insert into session(id,expires_at,token,user_id) values (?,?,?,?)",
				)
				.bind(id, expiresAt, id, id),
		]),
	);
	const viewers = members.map((id) => ({
		organizationId,
		channelId,
		memberId: id,
		manager: false,
		sessionId: id,
		expiresAt,
		name: id,
	}));
	const open = async (viewer: (typeof viewers)[number]) => {
		const response = await mf.dispatchFetch(
			`https://${organizationId}/connect`,
			{
				headers: {
					Upgrade: "websocket",
					"X-Viewer": encodeURIComponent(JSON.stringify(viewer)),
				},
			},
		);
		const ws = response.webSocket;
		expect.assert(ws);
		let town: Extract<RoomEvent, { type: "town" }> | undefined;
		let denied: string | undefined;
		const signals: string[] = [];
		ws.addEventListener("message", (e) => {
			const msg = roomEvent.parse(JSON.parse(String(e.data)));
			if (msg.type === "town") town = msg;
			if (msg.type === "denied") denied = msg.reason;
			if (msg.type === "signal") signals.push(msg.from);
		});
		ws.accept();
		return {
			ws,
			signals,
			get town() {
				return town;
			},
			get denied() {
				return denied;
			},
		};
	};
	const clients = await Promise.all(viewers.map(open));
	const first = itemAt(clients);
	first.ws.send('{"type":"start"}');
	await vi.waitFor(() => expect(first.town?.self).toBeTruthy(), {
		timeout: 5000,
	});
	const postId = first.town?.postId;
	expect.assert(postId);
	const join = JSON.stringify({ type: "join", postId });
	for (const other of clients.slice(1)) other.ws.send(join);
	await vi.waitFor(
		() => {
			expect(first.town?.count).toBe(limit);
			expect(clients.filter((c) => c.denied)).toHaveLength(1);
		},
		{ timeout: 15000 },
	);
	const overflow = itemAt(clients.filter((c) => c.denied));
	expect(overflow.denied).toBe("This Town is full.");
	expect(overflow.town?.peers).toHaveLength(0);
	const feed = await api.posts.feed({
		organizationId,
		channelId,
		before: null,
	});
	expect(itemAt(feed.posts).town).toEqual({
		status: "live",
		count: limit,
	});
	// One directed message per pair in each direction. Only the intended
	// participant can see each signal, even with a waiting observer.
	const active = clients.filter((client) => client !== overflow);
	await vi.waitFor(() =>
		expect(
			active.every((c) => c.town?.self && c.town.peers.length === limit),
		).toBe(true),
	);
	const signalTo = (to: string | null | undefined) =>
		JSON.stringify({
			type: "signal",
			to,
			signal: { type: "offer", sdp: "test" },
		});
	for (const sender of active)
		for (const target of active)
			if (sender !== target) sender.ws.send(signalTo(target.town?.self));
	await vi.waitFor(
		() => {
			for (const target of active)
				expect(target.signals.toSorted()).toEqual(
					active
						.filter((c) => c !== target)
						.map((c) => c.town?.self)
						.sort(),
				);
		},
		{ timeout: 10000 },
	);
	expect(overflow.signals).toHaveLength(0);
	const former = first.town?.self;
	first.ws.send('{"type":"leave"}');
	await vi.waitFor(() => expect(overflow.town?.count).toBe(limit - 1));
	overflow.ws.send(join);
	await vi.waitFor(() => expect(overflow.town?.self).toBeTruthy());
	expect(overflow.town?.count).toBe(limit);
	const remaining = itemAt(active, 1);
	remaining.ws.send(signalTo(former));
	remaining.ws.send(signalTo(overflow.town?.self));
	await vi.waitFor(() =>
		expect(overflow.signals).toEqual([remaining.town?.self]),
	);
	expect(first.signals).toHaveLength(limit - 1);
	// Revalidation must match the session to that exact membership.
	await db
		.prepare("delete from session where id=?")
		.bind(itemAt(members, 1))
		.run();
	const room = env.WORKSPACES?.getByName(organizationId) as unknown as {
		townAccess(viewers: unknown[]): Promise<unknown[]>;
	};
	const check = await room.townAccess([
		...viewers,
		{ ...itemAt(viewers, 2), sessionId: itemAt(members, 3) },
	]);
	expect(check.filter(Boolean)).toHaveLength(limit);
	expect(check[1]).toBeNull();
	expect(check.at(-1)).toBeNull();
	for (const other of clients.slice(1)) other.ws.close();
	await vi.waitFor(() => expect(first.town?.count).toBe(0), { timeout: 7000 });
	first.ws.close();
});
