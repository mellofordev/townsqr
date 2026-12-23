import { expect, test, vi } from "vitest";
import {
	limitCamera,
	videoProfile,
} from "#/features/town/call/video/codecs.ts";
import { direct, type Link } from "#/features/town/call/video/protocol.ts";

test("camera quality follows the active camera count and screen quality follows room size", () => {
	expect(
		[1, 3, 4, 8, 9, 16, 17, 25].map((n) => videoProfile("camera", n).bitrate),
	).toEqual([420000, 420000, 240000, 240000, 140000, 140000, 90000, 90000]);
	expect(videoProfile("camera", 25)).toMatchObject({
		width: 256,
		height: 144,
		fps: 10,
	});
	expect(videoProfile("screen", 25)).toEqual(videoProfile("screen", 1));
	for (const n of [26, 36])
		expect(videoProfile("camera", n)).toEqual({
			width: 192,
			height: 108,
			fps: 8,
			bitrate: 65000,
		});
	for (const n of [37, 50])
		expect(videoProfile("camera", n)).toEqual({
			width: 160,
			height: 90,
			fps: 6,
			bitrate: 45000,
		});
	expect(videoProfile("camera", 1, 50)).toEqual(videoProfile("camera", 1));
	expect(videoProfile("screen", 1, 50)).toEqual({
		width: 1920,
		height: 1080,
		fps: 8,
		bitrate: 600000,
	});
});

test("native camera fallback scales back down for a grid and restores small call settings", async () => {
	const encoding: RTCRtpEncodingParameters = {};
	const setParameters = vi.fn();
	const sender = {
		track: { getSettings: () => ({ width: 640, height: 360 }) },
		getParameters: () => ({ encodings: [encoding] }),
		setParameters,
	} as unknown as RTCRtpSender;
	await limitCamera(sender, 25);
	expect(encoding).toEqual({
		maxBitrate: 90000,
		maxFramerate: 10,
		scaleResolutionDownBy: 2.5,
	});
	await limitCamera(sender, 24);
	expect(setParameters).toHaveBeenCalledOnce();
	await limitCamera(sender, 50);
	expect(encoding).toEqual({
		maxBitrate: 45000,
		maxFramerate: 6,
		scaleResolutionDownBy: 4,
	});
	await limitCamera(sender, 2);
	expect(encoding).toEqual({ scaleResolutionDownBy: 1 });
	setParameters.mockRejectedValueOnce(new Error("Unsupported"));
	await expect(limitCamera(sender, 9)).resolves.toBeUndefined();
});

test("a direct connection that moves to TURN stops carrying distributed pieces", () => {
	const getSelectedCandidatePair = vi.fn(() => ({
		local: { type: "host" },
		remote: { type: "host" },
	}));
	const iceTransport = Object.assign(new EventTarget(), {
		onselectedcandidatepairchange: null,
		getSelectedCandidatePair,
	});
	const link = {
		connection: { sctp: { transport: { iceTransport } } },
		channel: { readyState: "open" },
	} as unknown as Link;
	expect(direct(link)).toBe(true);
	expect(direct(link)).toBe(true);
	expect(getSelectedCandidatePair).toHaveBeenCalledOnce();
	getSelectedCandidatePair.mockReturnValue({
		local: { type: "host" },
		remote: { type: "relay" },
	});
	iceTransport.dispatchEvent(new Event("selectedcandidatepairchange"));
	expect(direct(link)).toBe(false);
});
