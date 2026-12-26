import type { Participant } from "@townsqr/contract/realtime";
import { expect, test, vi } from "vitest";
import { CallMedia } from "#/features/town/call/media.ts";

test("early candidates travel in SDP once, and missing or late candidates still trickle", async () => {
	vi.useFakeTimers();
	vi.stubGlobal("window", globalThis);
	vi.stubGlobal(
		"Audio",
		class {
			pause() {}
		},
	);
	const inSdp = "candidate:1 1 udp 1 127.0.0.1 1000 typ host";
	const absent = "candidate:2 1 udp 1 127.0.0.1 2000 typ host";
	const late = "candidate:3 1 udp 1 127.0.0.1 3000 typ host";
	const sdp = `v=0\r\na=ice-ufrag:abc\r\na=${inSdp}\r\n`;
	let emit = (_: string) => {};
	vi.stubGlobal(
		"RTCPeerConnection",
		class {
			onicecandidate?: (event: { candidate: { candidate: string } }) => void;
			addTransceiver() {}
			close() {}
			getTransceivers() {
				return [
					{ receiver: { track: { kind: "video" } } },
					{ receiver: { track: { kind: "video" } } },
				];
			}
			localDescription = { type: "offer", sdp };
			setLocalDescription() {
				emit = (candidate) =>
					this.onicecandidate?.({ candidate: { candidate } });
				emit(`${inSdp} ufrag abc`);
				emit(absent);
			}
		},
	);
	const send = vi.fn();
	const error = vi.fn();
	const media = new CallMedia(
		{ getAudioTracks: () => [], getTracks: () => [] } as unknown as MediaStream,
		{ send, error, blocked: vi.fn(), update: vi.fn() },
	);
	const member = (id: string): Participant => ({
		id,
		memberId: "member",
		name: id,
		camera: false,
		muted: false,
		screen: false,
	});
	try {
		media.sync("a", [member("a"), member("b")]);
		await vi.advanceTimersByTimeAsync(110);
		emit(late);
		expect(error).not.toHaveBeenCalled();
		expect(send.mock.calls.map(([m]) => m.signal)).toEqual([
			{ type: "offer", sdp },
			expect.objectContaining({ type: "ice", candidate: absent }),
			expect.objectContaining({ type: "ice", candidate: late }),
		]);
		media.stop();
		emit(late);
		expect(send).toHaveBeenCalledTimes(3);
		expect(vi.getTimerCount()).toBe(0);
	} finally {
		vi.unstubAllGlobals();
		vi.useRealTimers();
	}
});

test("a 50-person join staggers offers across roster updates and cancels departed peers", async () => {
	vi.useFakeTimers();
	vi.stubGlobal("window", globalThis);
	vi.stubGlobal(
		"Audio",
		class {
			pause() {}
		},
	);
	vi.stubGlobal(
		"RTCPeerConnection",
		class {
			iceGatheringState = "complete";
			localDescription = { type: "offer", sdp: "v=0\r\n" };
			addTransceiver() {}
			setLocalDescription() {}
			getTransceivers() {
				return Array.from({ length: 2 }, () => ({
					receiver: { track: { kind: "video" } },
				}));
			}
			close() {}
		},
	);
	const send = vi.fn();
	const error = vi.fn();
	const media = new CallMedia(
		{ getAudioTracks: () => [], getTracks: () => [] } as unknown as MediaStream,
		{ send, error, blocked: vi.fn(), update: vi.fn() },
	);
	const members = Array.from({ length: 50 }, (_, i) => ({
		id: String(i).padStart(2, "0"),
		memberId: "member",
		name: "guest",
		camera: false,
		muted: false,
		screen: false,
	}));
	try {
		media.sync("00", members.slice(0, 30));
		media.sync("00", members);
		await vi.advanceTimersByTimeAsync(0);
		expect(send).toHaveBeenCalledTimes(1);
		await vi.advanceTimersByTimeAsync(900);
		expect(send).toHaveBeenCalledTimes(7);
		const remaining = members.filter((p) => p.id !== "24");
		media.sync("00", remaining);
		await vi.advanceTimersByTimeAsync(6400);
		expect(send.mock.calls.map(([m]) => m.to)).toEqual(
			remaining.slice(1).map((p) => p.id),
		);
		expect(error).not.toHaveBeenCalled();
	} finally {
		media.stop();
		vi.unstubAllGlobals();
		const timers = vi.getTimerCount();
		vi.useRealTimers();
		expect(timers).toBe(0);
	}
});
