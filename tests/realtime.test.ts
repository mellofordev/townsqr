import { expect, test } from "vitest";
import { townStatusFor } from "#/lib/posts.ts";
import { connection, notification } from "#/server/room-protocol.ts";
import {
	callLimit,
	command,
	decodeFrame,
	roomEvent,
	townSnapshot,
} from "#/types/realtime.ts";

const peer = {
	id: crypto.randomUUID(),
	name: "Alex",
	muted: false,
	camera: false,
	screen: false,
};
const live = {
	type: "town",
	postId: 8,
	count: 1,
	self: peer.id,
	peers: [peer],
};
const observer = { ...live, self: null, peers: [] };

test("the roster for a participant must include that participant exactly once", () => {
	expect(roomEvent.parse(live)).toEqual(live);
	for (const bad of [
		{ ...live, count: 2 },
		{ ...live, self: crypto.randomUUID() },
		{ ...live, peers: [peer, peer], count: 2 },
		{ ...live, self: null },
	])
		expect(roomEvent.safeParse(bad).success).toBe(false);
});

test("an observer only receives a live post and count or an empty room", () => {
	const idle = { ...observer, postId: null, count: 0 };
	expect(roomEvent.parse(idle)).toEqual(idle);
	expect(roomEvent.parse(observer)).toEqual(observer);
	for (const bad of [
		{ ...observer, count: 0 },
		{ ...observer, count: callLimit + 1 },
		{ ...idle, count: 1 },
		{ ...idle, peers: [peer] },
	])
		expect(roomEvent.safeParse(bad).success).toBe(false);
});

test("invalid frames and commands fail at the socket boundary", () => {
	expect(decodeFrame(command, '{"type":"join","postId":8}')).toEqual({
		type: "join",
		postId: 8,
	});
	for (const invalid of [
		"{",
		new ArrayBuffer(1),
		'{"type":"join","postId":-1}',
		JSON.stringify(live),
	]) {
		expect(decodeFrame(command, invalid)).toBeUndefined();
	}
	expect(decodeFrame(roomEvent, '{"type":"start"}')).toBeUndefined();
	expect(
		decodeFrame(
			roomEvent,
			'{"type":"iceServers","servers":[{"urls":["https://invalid.example"]}]}',
		),
	).toBeUndefined();
});

test("a saved socket cannot have a half-joined or conflicting membership", () => {
	const viewer = {
		organizationId: "studio",
		channelId: "general",
		memberId: "alex",
		manager: false,
		sessionId: "s",
		expiresAt: Date.now() + 60_000,
		name: peer.name,
	};
	const town = { postId: 8, databaseBinding: "WORKSPACE_DB_001" };
	const active = { ...viewer, town, peer };
	expect(connection.parse(active)).toEqual(active);
	expect(connection.parse(viewer)).toEqual(viewer);
	expect(connection.safeParse({ ...viewer, joining: peer.id }).success).toBe(
		true,
	);
	for (const bad of [
		{ ...viewer, peer },
		{ ...viewer, town },
		{ ...active, channelId: null },
		{ ...active, joining: peer.id },
	]) {
		expect(connection.safeParse(bad).success).toBe(false);
	}
	expect(
		notification.safeParse({
			change: { type: "feed.changed", channelId: "general" },
			databaseBinding: "CORE_DB",
		}).success,
	).toBe(false);
});

test("a missing snapshot differs from a confirmed end to a Town", () => {
	expect(townStatusFor(null, 8)).toEqual({ status: "unavailable" });
	expect(townStatusFor(townSnapshot.parse({ "9": 1 }), 8)).toEqual({
		status: "ended",
	});
	expect(townStatusFor(townSnapshot.parse({ "8": 2 }), 8)).toEqual({
		status: "live",
		count: 2,
	});
	expect(townSnapshot.safeParse({ "8": -1 }).success).toBe(false);
});
