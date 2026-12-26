import { expect, test, vi } from "vitest";
import type {
	decodeVideo,
	encodeVideo,
} from "#/features/town/call/video/codecs.ts";
import { VideoDistribution } from "#/features/town/call/video/distribution.ts";
import { label } from "#/features/town/call/video/protocol.ts";
import { fingerprint, parsePiece } from "#/features/town/call/video/stripes.ts";

// Replace capture and rendering only. Route each publisher's unique frame
// through the normal control parser, relay, repair and verification path.
const encoders = new Map<string, Parameters<typeof encodeVideo>[3]>();
vi.mock("#/features/town/call/video/codecs.ts", () => ({
	canDecode: () => true,
	canEncode: () => true,
	encodeVideo(...[, , track, output]: Parameters<typeof encodeVideo>) {
		encoders.set(track.id, output);
		return { stop: () => encoders.delete(track.id), update() {} };
	},
	decodeVideo(...[, rendered]: Parameters<typeof decodeVideo>) {
		return {
			write(seq: number, _key: boolean, data: Uint8Array) {
				rendered({ id: String(data[0]) } as MediaStreamTrack, seq);
			},
			stop() {},
		};
	},
}));

function endpoint(dist: VideoDistribution, id: string) {
	const channel = {
		label,
		readyState: "open",
		bufferedAmount: 0,
		onopen() {},
		onmessage(_: { data: string | ArrayBuffer }) {},
		close() {},
		send(_: string | ArrayBuffer) {},
	};
	dist.connect(
		id,
		{
			createDataChannel: () => channel,
			sctp: {
				transport: {
					iceTransport: {
						getSelectedCandidatePair: () => ({
							local: { type: "host" },
							remote: { type: "host" },
						}),
					},
				},
			},
		} as unknown as RTCPeerConnection,
		true,
	);
	return channel;
}

test("50 simultaneous cameras reach all 2,450 destinations with a late viewer and one missing lane", async () => {
	vi.useFakeTimers();
	vi.stubGlobal("window", globalThis);
	vi.stubGlobal("navigator", { userAgent: "desktop" });
	const roster = Array.from({ length: 50 }, (_, i) => ({
		id: crypto.randomUUID(),
		memberId: "member",
		name: String(i),
		camera: true,
		muted: false,
		screen: false,
	}));
	const clients = roster.map(({ id, name }) => {
		const dist = new VideoDistribution(() => {});
		dist.sync(id, roster);
		dist.setTrack("camera", { id: name } as MediaStreamTrack);
		return { id, name, dist };
	});
	let closed = false;
	const connectLate: (() => void)[] = [];
	const deliver = (
		to: ReturnType<typeof endpoint>,
		data: string | ArrayBuffer,
	) => {
		if (closed || (data instanceof ArrayBuffer && parsePiece(data)?.lane === 1))
			return;
		to.onmessage({ data });
	};
	try {
		for (const [i, a] of clients.entries())
			for (const b of clients.slice(i + 1)) {
				const left = endpoint(a.dist, b.id);
				const right = endpoint(b.dist, a.id);
				left.send = (data) => deliver(right, data);
				right.send = (data) => deliver(left, data);
				left.onopen();
				if (b === clients.at(-1)) connectLate.push(() => right.onopen());
				else right.onopen();
			}
		vi.advanceTimersByTime(550);
		expect(encoders.size).toBe(50);
		for (const connect of connectLate) connect();
		await Promise.all(
			clients.map(async ({ name }) => {
				const frame = new Uint8Array(257).fill(Number(name));
				encoders.get(name)?.(0, true, await fingerprint(frame), frame);
			}),
		);
		const delivered = () =>
			clients.reduce(
				(n, { id, dist }) =>
					n +
					clients.filter(
						(peer) =>
							id !== peer.id &&
							dist.incoming(peer.id, "camera")?.id === peer.name &&
							peer.dist.outgoing(id, "camera") === null,
					).length,
				0,
			);
		await vi.waitFor(() => expect(delivered()).toBe(2450), { timeout: 3000 });
	} finally {
		closed = true;
		for (const { dist } of clients) dist.stop();
		vi.unstubAllGlobals();
		vi.useRealTimers();
	}
	expect(encoders.size).toBe(0);
});
