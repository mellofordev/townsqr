import type { Participant } from "@townsqr/contract/realtime";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { steady, watchHealth } from "#/features/town/call/health.ts";
import { townState } from "#/features/town/town-mark.tsx";

beforeEach(() => void vi.useFakeTimers());
afterEach(() => {
	vi.useRealTimers();
	vi.unstubAllGlobals();
});

function link() {
	const source = { audioLevel: 0, rtpTimestamp: 0 };
	const sent = { mic: 0, loss: 0, roundTrip: 0.05 };
	const stats = (...items: object[]) => new Map(Object.entries(items));
	const receiver = {
		track: { kind: "audio" },
		getSynchronizationSources: () => [source],
		getStats: async () => stats(),
	};
	const sender = {
		track: { kind: "audio" },
		getStats: async () =>
			stats(
				{ type: "media-source", audioLevel: sent.mic },
				{
					type: "remote-inbound-rtp",
					fractionLost: sent.loss,
					roundTripTime: sent.roundTrip,
				},
			),
	};
	const connection = {
		connectionState: "connected",
		getReceivers: () => [receiver],
		getSenders: () => [sender],
	};
	return {
		source,
		sent,
		connection: connection as unknown as RTCPeerConnection,
	};
}

test("talking follows either side's voice and ignores a stale level", async () => {
	const { source, sent, connection } = link();
	const change = vi.fn();
	const stop = watchHealth(() => [connection], change);
	await vi.advanceTimersByTimeAsync(2000);
	expect(change).not.toHaveBeenCalled();
	Object.assign(source, { audioLevel: 0.2, rtpTimestamp: 1 });
	await vi.advanceTimersByTimeAsync(400);
	expect(change).toHaveBeenLastCalledWith({ talking: true, poor: false });
	await vi.advanceTimersByTimeAsync(2000);
	expect(change).toHaveBeenLastCalledWith({ talking: false, poor: false });
	sent.mic = 0.2;
	await vi.advanceTimersByTimeAsync(400);
	expect(change).toHaveBeenLastCalledWith({ talking: true, poor: false });
	stop();
	expect(vi.getTimerCount()).toBe(0);
});

test("a connection is poor only while the trouble lasts", async () => {
	const { sent, connection } = link();
	const change = vi.fn();
	const stop = watchHealth(() => [connection], change);
	sent.loss = 0.3;
	await vi.advanceTimersByTimeAsync(400);
	expect(change).not.toHaveBeenCalled();
	await vi.advanceTimersByTimeAsync(2000);
	expect(change).toHaveBeenLastCalledWith({ talking: false, poor: true });
	sent.loss = 0;
	await vi.advanceTimersByTimeAsync(4000);
	expect(change).toHaveBeenLastCalledWith({ talking: false, poor: false });
	stop();
});

test("a brief blip does not change a steady reading", () => {
	const settle = steady(2);
	expect(
		[true, false, true, true, false, true, false, false].map(settle),
	).toEqual([false, false, false, true, true, true, true, false]);
});

test("a Town shows the state that matters most", () => {
	const peer = { id: "a" } as Participant;
	const quiet = { talking: false, poor: false };
	const call = { self: peer.id, peers: [peer, peer], health: quiet };
	expect(townState({ ...call, self: null, peers: [] })).toBe("connecting");
	expect(townState({ ...call, peers: [peer] })).toBe("waiting");
	expect(townState(call)).toBe("active");
	expect(townState({ ...call, health: { ...quiet, talking: true } })).toBe(
		"talking",
	);
	expect(townState({ ...call, health: { talking: true, poor: true } })).toBe(
		"poor",
	);
});
