import { expect, test } from "vitest";
import {
	assemble,
	fingerprint,
	frameLimit,
	helperCount,
	parsePiece,
	stripe,
} from "#/features/town/call/video/stripes.ts";

test("any four lanes recover every part of an odd-sized frame, including a large key frame", async () => {
	for (const size of [1, 2, 3, 4, 5, 49151, 49152, 49153, 96005, frameLimit]) {
		const data = Uint8Array.from(
			{ length: size },
			(_, i) => (i * 17 + (i >>> 8)) % 251,
		);
		const packets: ArrayBuffer[] = [];
		stripe(data, 42, 99, (_, packet) => packets.push(packet));
		const hash = await fingerprint(data);
		for (let lost = 0; lost < helperCount; lost++) {
			const received = new Map<number, Uint8Array>();
			for (const packet of packets.toReversed()) {
				expect(packet.byteLength).toBeLessThan(16384);
				const piece = parsePiece(packet);
				expect.assert(piece);
				expect(piece).toMatchObject({ session: 42, seq: 99 });
				if (piece.lane !== lost) received.set(piece.index, piece.bytes);
			}
			const result = assemble(size, received);
			expect.assert(result);
			expect(await fingerprint(result)).toBe(hash);
			received.clear();
			expect(assemble(size, received)).toBeUndefined();
		}
	}
});

test("rejects oversized frames, invalid headers and two lost lanes", () => {
	expect(parsePiece(new ArrayBuffer(12))).toBeUndefined();
	expect(parsePiece(new ArrayBuffer(16384))).toBeUndefined();
	const malformed = new ArrayBuffer(16);
	new DataView(malformed).setUint32(8, 9999);
	expect(parsePiece(malformed)).toBeUndefined();
	expect(() =>
		stripe(new Uint8Array(frameLimit + 1), 1, 1, () => {}),
	).toThrow();
	const pieces = new Map<number, Uint8Array>();
	stripe(new Uint8Array(100), 1, 1, (lane, packet) => {
		const piece = parsePiece(packet);
		if (piece && lane > 1) pieces.set(piece.index, piece.bytes);
	});
	expect(assemble(100, pieces)).toBeUndefined();
});
