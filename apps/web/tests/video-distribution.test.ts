import type { Participant } from "@townsqr/contract/realtime";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { VideoDistribution } from "#/features/town/call/video/distribution.ts";
import { parsePiece, stripe } from "#/features/town/call/video/stripes.ts";

const codec = vi.hoisted(() => ({
	close: vi.fn(),
	backlogged: undefined as undefined | ((next: number, fps: number) => boolean),
	output: undefined as
		| undefined
		| ((
				seq: number,
				key: boolean,
				hash: string,
				data: Uint8Array<ArrayBuffer>,
		  ) => void),
}));
vi.mock("#/features/town/call/video/codecs.ts", () => ({
	canEncode: () => true,
	canDecode: () => true,
	encodeVideo: (
		_source: string,
		_count: number,
		_: MediaStreamTrack,
		output: typeof codec.output,
		_fail: () => void,
		backlogged: typeof codec.backlogged,
	) => {
		codec.output = output;
		codec.backlogged = backlogged;
		return { stop: codec.close, update: vi.fn() };
	},
	decodeVideo: () => ({ write: vi.fn(), stop: codec.close }),
}));

const display = {} as MediaStreamTrack;
const presenter = crypto.randomUUID();
const ids = Array.from({ length: 7 }, () => crypto.randomUUID());
function roster(): Participant[] {
	return [presenter, ...ids].map((id) => ({
		id,
		memberId: "member",
		name: id,
		camera: false,
		muted: false,
		screen: id === presenter,
	}));
}
function link(dist: VideoDistribution, id: string, relay = false) {
	const sent: (string | ArrayBuffer)[] = [];
	const channel = {
		send: (value: string | ArrayBuffer) => sent.push(value),
		close: vi.fn(),
		readyState: "open",
		label: "town-screen-v1",
		bufferedAmount: 0,
		onmessage: (_: { data: unknown }) => {},
	};
	const pc = {
		createDataChannel: () => channel,
		sctp: {
			transport: {
				iceTransport: {
					getSelectedCandidatePair: () => ({
						local: { type: "host" },
						remote: { type: relay ? "relay" : "host" },
					}),
				},
			},
		},
	};
	dist.connect(id, pc as unknown as RTCPeerConnection, true);
	return {
		sent,
		channel,
		send: (data: unknown) =>
			channel.onmessage({
				data: data instanceof ArrayBuffer ? data : JSON.stringify(data),
			}),
		packets: () =>
			sent.filter(
				(value): value is ArrayBuffer => value instanceof ArrayBuffer,
			),
	};
}
beforeEach(() => {
	vi.useFakeTimers();
	vi.stubGlobal("window", globalThis);
	vi.stubGlobal("navigator", { userAgent: "desktop" });
});
afterEach(() => {
	vi.unstubAllGlobals();
	vi.useRealTimers();
	vi.clearAllMocks();
	codec.output = undefined;
	codec.backlogged = undefined;
});

test("pace the camera only when most receivers are behind", () => {
	const dist = new VideoDistribution(vi.fn());
	const links = ids.map((id) => link(dist, id));
	for (const l of links) l.send({ type: "ready", helper: true, cameras: true });
	dist.sync(
		presenter,
		roster().map((p) => ({ ...p, camera: p.id === presenter })),
	);
	dist.setTrack("camera", display);
	vi.advanceTimersByTime(550);
	const plan = links[0]?.sent[0];
	expect.assert(typeof plan === "string");
	const { session } = JSON.parse(plan);
	expect(codec.backlogged?.(4, 10)).toBe(false);
	expect(codec.backlogged?.(5, 10)).toBe(true);
	for (const l of links.slice(0, 4))
		l.send({ type: "playing", session, seq: 4 });
	expect(codec.backlogged?.(6, 10)).toBe(false);
	expect(codec.backlogged?.(10, 10)).toBe(true);
	dist.stop();
});

test("five helpers carry the screen, a relayed viewer stays native and a stalled viewer falls back independently", () => {
	const dist = new VideoDistribution(vi.fn());
	const links = ids.map((id, i) => link(dist, id, i === 6));
	for (const entry of links) entry.send({ type: "ready", helper: true });
	dist.sync(presenter, roster());
	dist.setTrack("screen", display);
	vi.advanceTimersByTime(550);
	expect(ids.map((id) => dist.outgoing(id, "screen"))).toEqual([
		null,
		null,
		null,
		null,
		null,
		null,
		display,
	]);
	codec.output?.(0, true, "a".repeat(44), new Uint8Array(640));
	expect(links.map((l) => l.packets().length)).toEqual([1, 1, 1, 1, 1, 0, 0]);
	const packet = links[0]?.packets()[0];
	expect.assert(packet);
	const session = parsePiece(packet)?.session;
	expect.assert(session);
	vi.advanceTimersByTime(3500);
	for (const l of links.slice(0, 5)) l.send({ type: "playing", session });
	vi.advanceTimersByTime(3000);
	expect(ids.map((id) => dist.outgoing(id, "screen"))).toEqual([
		null,
		null,
		null,
		null,
		null,
		display,
		display,
	]);
	links[0]?.send({ type: "stop", session });
	expect(ids.map((id) => dist.outgoing(id, "screen"))).toEqual([
		display,
		null,
		null,
		null,
		null,
		display,
		display,
	]);
	links[1]?.send({ type: "stop", session });
	expect(ids.every((id) => dist.outgoing(id, "screen") === display)).toBe(true);
	expect(codec.close).toHaveBeenCalledOnce();
	dist.stop();
	expect(links.every((l) => l.channel.close.mock.calls.length === 1)).toBe(
		true,
	);
	expect(vi.getTimerCount()).toBe(0);
});

test("replan after a departure, ignore stale controls, and keep multiple presenters on native video", () => {
	const dist = new VideoDistribution(vi.fn());
	const links = ids.map((id) => link(dist, id));
	for (const entry of links) entry.send({ type: "ready", helper: true });
	dist.sync(presenter, roster());
	dist.setTrack("screen", display);
	vi.advanceTimersByTime(550);
	const start = links[0]?.sent[0];
	expect.assert(typeof start === "string");
	const session = JSON.parse(start).session;
	dist.sync(presenter, roster().slice(0, -1));
	vi.advanceTimersByTime(550);
	expect(codec.close).toHaveBeenCalledOnce();
	links[0]?.send({ type: "stop", session });
	expect(
		ids.slice(0, -1).every((id) => dist.outgoing(id, "screen") === null),
	).toBe(true);
	dist.sync(
		presenter,
		roster().map((p, i) => ({ ...p, screen: i <= 1 })),
	);
	vi.advanceTimersByTime(550);
	expect(ids.every((id) => dist.outgoing(id, "screen") === display)).toBe(true);
	dist.stop();
});

test("forward only the assigned presenter's lane, once, to current viewers with room in their queues", () => {
	const self = ids[0];
	expect.assert(self);
	const dist = new VideoDistribution(vi.fn());
	const source = link(dist, presenter);
	const others = ids.slice(1).map((id) => link(dist, id));
	dist.sync(self, roster());
	const plan = { type: "start", viewers: ids, session: 11 };
	others[0]?.send(plan);
	const packets: ArrayBuffer[] = [];
	stripe(Uint8Array.of(1, 2, 3, 4), 11, 0, (_, packet) => packets.push(packet));
	source.send(packets[0]);
	expect(others.every((o) => o.sent.length === 0)).toBe(true);
	source.send({ ...plan, viewers: [...ids, crypto.randomUUID()] });
	source.send(packets[0]);
	expect(others.every((o) => o.sent.length === 0)).toBe(true);
	source.send(plan);
	source.send({
		type: "frame",
		seq: 0,
		session: 11,
		key: true,
		size: 4,
		hash: "a".repeat(44),
	});
	const slow = others[1];
	expect.assert(slow);
	slow.channel.bufferedAmount = 500000;
	source.send({ type: "exclude", session: 11, viewer: ids[1] });
	others[0]?.send(packets[0]);
	source.send(packets[1]);
	source.send(packets[0]);
	source.send(packets[0]);
	expect(others.map((o) => o.packets().length)).toEqual([0, 0, 1, 1, 1, 1]);
	dist.stop();
	expect(codec.close).toHaveBeenCalledOnce();
});

test("fewer than five eligible helpers use direct screen tracks", () => {
	const dist = new VideoDistribution(vi.fn());
	for (const [i, id] of ids.entries())
		link(dist, id).send({ type: "ready", helper: i < 4 });
	dist.sync(presenter, roster());
	dist.setTrack("screen", display);
	vi.advanceTimersByTime(550);
	expect(ids.every((id) => dist.outgoing(id, "screen") === display)).toBe(true);
	expect(codec.output).toBeUndefined();
	dist.stop();
});

test("a full room allows for staggered connections only until playback starts", () => {
	const members = roster();
	while (members.length < 50)
		members.push({
			id: crypto.randomUUID(),
			memberId: "member",
			name: "guest",
			screen: false,
			camera: false,
			muted: false,
		});
	const dist = new VideoDistribution(vi.fn());
	const links = ids.map((id) => link(dist, id));
	for (const l of links) l.send({ type: "ready", helper: true });
	dist.sync(presenter, members);
	dist.setTrack("screen", display);
	vi.advanceTimersByTime(550);
	const start = JSON.parse(String(links[0]?.sent[0]));
	const self = ids[0];
	expect.assert(self);
	const watching = new VideoDistribution(vi.fn());
	const fromPresenter = link(watching, presenter);
	watching.sync(self, members);
	fromPresenter.send(start);
	// The publisher is reachable before all helper paths finish connecting.
	vi.advanceTimersByTime(7500);
	expect(codec.close).not.toHaveBeenCalled();
	for (const l of links)
		l.send({ type: "playing", session: start.session, seq: 0 });
	vi.advanceTimersByTime(3000);
	expect(JSON.parse(String(fromPresenter.sent[0]))).toEqual({
		type: "stop",
		session: start.session,
	});
	expect(dist.outgoing(self, "screen")).toBeNull();
	vi.advanceTimersByTime(3000);
	expect(dist.outgoing(self, "screen")).toBe(display);
	dist.stop();
	watching.stop();
});

test("a late viewer joins the running session without restarting the encoder", () => {
	const dist = new VideoDistribution(vi.fn());
	const links = ids.map((id) => link(dist, id));
	const viewer = ids[5];
	const late = links[5];
	expect.assert(viewer && late);
	for (const l of links.slice(0, 5)) l.send({ type: "ready", helper: true });
	dist.sync(presenter, roster());
	dist.setTrack("screen", display);
	vi.advanceTimersByTime(550);
	const start = JSON.parse(String(links[0]?.sent[0]));
	expect(dist.outgoing(viewer, "screen")).toBe(display);
	late.send({ type: "ready", helper: false });
	late.send({ type: "ready", helper: false });
	expect(late.sent.map((s) => JSON.parse(String(s)))).toEqual([
		{ ...start, viewers: ids.slice(0, 6) },
	]);
	for (const l of links.slice(0, 5)) {
		expect(l.sent).toHaveLength(2);
		expect(JSON.parse(String(l.sent[1]))).toEqual({
			type: "include",
			session: start.session,
			viewer,
		});
	}
	expect(dist.outgoing(viewer, "screen")).toBeNull();
	expect(codec.close).not.toHaveBeenCalled();
	dist.stop();
});

test.each([
	25, 50,
])("all %i cameras can publish with an equal share of forwarding on eligible devices", (count) => {
	const participants = Array.from({ length: count }, () => ({
		id: crypto.randomUUID(),
		memberId: "member",
		name: "guest",
		camera: true,
		screen: false,
		muted: false,
	}));
	const loads = new Map(participants.map((p) => [p.id, 0]));
	for (const { id: self } of participants) {
		const dist = new VideoDistribution(vi.fn());
		const links = participants
			.filter((p) => p.id !== self)
			.map(({ id }) => ({ id, link: link(dist, id) }));
		for (const l of links)
			l.link.send({ type: "ready", helper: true, cameras: true });
		dist.sync(self, participants);
		dist.setTrack("camera", display);
		vi.advanceTimersByTime(550);
		codec.output?.(0, true, "a".repeat(44), new Uint8Array(512));
		for (const { id, link: l } of links) {
			const start = l.sent[0];
			expect.assert(typeof start === "string");
			expect(JSON.parse(start)).toMatchObject({
				type: "start",
				source: "camera",
			});
			expect(dist.outgoing(id, "camera")).toBeNull();
			loads.set(id, (loads.get(id) ?? 0) + l.packets().length);
		}
		dist.stop();
	}
	expect([...loads.values()]).toEqual(Array(count).fill(5));
	expect(codec.close).toHaveBeenCalledTimes(count);
	expect(vi.getTimerCount()).toBe(0);
});

test("a camera and screen publish independently, with native camera fallback for older peers", () => {
	const dist = new VideoDistribution(vi.fn());
	const links = ids.map((id) => link(dist, id));
	for (const [i, l] of links.entries())
		l.send({ type: "ready", helper: true, cameras: i !== 6 });
	const participants = roster().map((p) => ({
		...p,
		camera: p.id === presenter,
	}));
	dist.sync(presenter, participants);
	dist.setTrack("screen", display);
	const camera = {} as MediaStreamTrack;
	dist.setTrack("camera", camera);
	vi.advanceTimersByTime(550);
	const modern = links[0];
	expect.assert(modern);
	const plans = modern.sent.map((v) => JSON.parse(String(v)));
	expect(plans.map((p) => p.source)).toEqual(["screen", "camera"]);
	expect(plans[0].session).not.toBe(plans[1].session);
	expect(ids.map((id) => dist.outgoing(id, "camera"))).toEqual([
		null,
		null,
		null,
		null,
		null,
		null,
		camera,
	]);
	expect(ids.every((id) => dist.outgoing(id, "screen") === null)).toBe(true);
	modern.send({ type: "stop", session: plans[1].session });
	expect(dist.outgoing(ids[0] ?? "", "camera")).toBe(camera);
	expect(ids.every((id) => dist.outgoing(id, "screen") === null)).toBe(true);
	dist.setTrack("camera", undefined);
	dist.sync(presenter, roster());
	expect(ids.every((id) => dist.outgoing(id, "camera") === null)).toBe(true);
	expect(codec.close).toHaveBeenCalledOnce();
	dist.stop();
	expect(codec.close).toHaveBeenCalledTimes(2);
});

test("a participant can relay multiple independent camera sessions only for active publishers", () => {
	const [self, a, b, ...peers] = ids;
	expect.assert(self && a && b);
	const dist = new VideoDistribution(vi.fn());
	const fromA = link(dist, a),
		fromB = link(dist, b);
	const rest = peers.map((id) => link(dist, id));
	const viewer = rest[0];
	expect.assert(viewer);
	for (const endpoint of [fromA, fromB, ...rest])
		endpoint.send({ type: "ready", helper: true, cameras: true });
	const rosterNow = roster().map((p) => ({
		...p,
		camera: p.id === a || p.id === b,
	}));
	dist.sync(self, rosterNow);
	const start = (publisher: string, session: number) => ({
		type: "start",
		viewers: ids.filter((id) => id !== publisher),
		session,
		source: "camera",
	});
	const frame = (session: number) => ({
		type: "frame",
		seq: 0,
		session,
		key: true,
		size: 4,
		hash: "a".repeat(44),
	});
	const packet = (session: number) => {
		const packets: ArrayBuffer[] = [];
		stripe(Uint8Array.of(1, 2, 3, 4), session, 0, (_, value) =>
			packets.push(value),
		);
		return packets[0];
	};
	viewer.send(start(peers[0] ?? "", 88));
	fromA.send(start(a, 10));
	fromB.send(start(b, 10));
	fromB.send(frame(10));
	fromB.send(packet(10));
	expect(viewer.packets()).toHaveLength(0);
	fromB.send(start(b, 20));
	for (const [l, session] of [
		[fromA, 10],
		[fromB, 20],
	] as const) {
		l.send(frame(session));
		l.send(packet(session));
	}
	expect(viewer.packets().map((p) => parsePiece(p)?.session)).toEqual([10, 20]);
	dist.sync(
		self,
		rosterNow.map((p) => ({ ...p, camera: p.id === b })),
	);
	expect(codec.close).toHaveBeenCalledOnce();
	for (const [l, session] of [
		[fromA, 10],
		[fromB, 20],
	] as const) {
		l.send({ ...frame(session), seq: 1 });
		stripe(Uint8Array.of(1, 2, 3, 4), session, 1, (i, p) => {
			if (!i) l.send(p);
		});
	}
	expect(viewer.packets().map((p) => parsePiece(p)?.session)).toEqual([
		10, 20, 20,
	]);
	dist.stop();
	expect(codec.close).toHaveBeenCalledTimes(2);
	expect(vi.getTimerCount()).toBe(0);
});
