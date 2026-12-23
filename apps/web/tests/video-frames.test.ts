import { expect, test, vi } from "vitest";
import { VideoFrames } from "#/features/town/call/video/frames.ts";
import {
	fingerprint,
	parsePiece,
	stripe,
} from "#/features/town/call/video/stripes.ts";

async function frame(seq: number, key: boolean) {
	const data = Uint8Array.of(seq, 1, 2, 3, 4);
	const info = { seq, key, size: data.length, hash: await fingerprint(data) };
	const packets: ArrayBuffer[] = [];
	stripe(data, 123, seq, (_, packet) => packets.push(packet));
	return {
		info,
		data,
		deliver(frames: VideoFrames) {
			for (const packet of packets.toReversed()) {
				const piece = parsePiece(packet);
				expect.assert(piece);
				frames.piece(piece);
				expect(frames.piece(piece)).toBe(false);
			}
		},
	};
}

test("helpers can beat the direct frame description and arrive out of order", async () => {
	const write = vi.fn();
	const fail = vi.fn();
	const frames = new VideoFrames(write, fail);
	const a = await frame(0, true);
	const b = await frame(1, false);
	b.deliver(frames);
	frames.describe(a.info);
	frames.describe(b.info);
	expect(write).not.toHaveBeenCalled();
	a.deliver(frames);
	await vi.waitFor(() => expect(write).toHaveBeenCalledTimes(2));
	expect(write.mock.calls).toEqual([
		[0, true, a.data],
		[1, false, b.data],
	]);
	expect(fail).not.toHaveBeenCalled();
});

test("skip a gap only at a verified key frame and discard stale pieces", async () => {
	const write = vi.fn();
	const frames = new VideoFrames(write, vi.fn());
	const a = await frame(0, true);
	frames.describe(a.info);
	a.deliver(frames);
	await vi.waitFor(() => expect(write).toHaveBeenCalledOnce());
	const lost = await frame(1, false);
	frames.describe(lost.info);
	for (let i = 2; i < 16; i++) {
		const f = await frame(i, i === 15);
		frames.describe(f.info);
		f.deliver(frames);
	}
	await vi.waitFor(() => expect(write).toHaveBeenCalledTimes(2));
	lost.deliver(frames);
	expect(write.mock.calls.map(([seq]) => seq)).toEqual([0, 15]);
});

test("missing frame descriptions recover on the next key frame", async () => {
	const write = vi.fn();
	const frames = new VideoFrames(write, vi.fn());
	for (const seq of [0, 2, 3]) {
		const f = await frame(seq, seq !== 2);
		frames.describe(f.info);
		f.deliver(frames);
		if (!seq) await vi.waitFor(() => expect(write).toHaveBeenCalledOnce());
	}
	await vi.waitFor(() => expect(write).toHaveBeenCalledTimes(2));
	expect(write.mock.calls.map(([seq]) => seq)).toEqual([0, 3]);
});

test("a helper forwards its assigned lane once even if recovery finished first", async () => {
	const write = vi.fn();
	const frames = new VideoFrames(write, vi.fn());
	const first = await frame(0, true);
	frames.describe(first.info);
	const packets: ArrayBuffer[] = [];
	stripe(first.data, 123, 0, (_, packet) => packets.push(packet));
	const late = packets.shift();
	expect.assert(late);
	const piece = parsePiece(late);
	expect.assert(piece);
	for (const packet of packets) {
		const part = parsePiece(packet);
		expect.assert(part);
		frames.piece(part);
	}
	await vi.waitFor(() => expect(write).toHaveBeenCalledOnce());
	expect(frames.relay(piece)).toBe(true);
	expect(frames.relay(piece)).toBe(false);
	expect(write).toHaveBeenCalledOnce();
});

test("a mismatched presenter digest or stopped call never reaches the decoder", async () => {
	const write = vi.fn();
	const fail = vi.fn();
	const frames = new VideoFrames(write, fail);
	const first = await frame(0, true);
	frames.describe({ ...first.info, hash: "invalid" });
	first.deliver(frames);
	await vi.waitFor(() => expect(fail).toHaveBeenCalledOnce());
	const ended = new VideoFrames(write, fail);
	ended.describe(first.info);
	first.deliver(ended);
	ended.stop();
	await new Promise((resolve) => setTimeout(resolve, 10));
	expect(write).not.toHaveBeenCalled();
});
