import type { VideoSource } from "@townsqr/contract/realtime";
import { fingerprint, frameLimit } from "./stripes.ts";

const codec = "vp8";
const screen = { width: 1920, height: 1080, fps: 15, bitrate: 1_200_000 };
const largeScreen = { width: 1920, height: 1080, fps: 8, bitrate: 600_000 };
const camera = { width: 640, height: 360, fps: 24, bitrate: 420_000 };

// Every viewer still has to decode all visible cameras. Trim both pixels
// and upload as the grid fills, independently of the shared screen.
export function videoProfile(
	source: VideoSource,
	cameras: number,
	participants = cameras,
) {
	// Each helper sends its piece to up to 48 other viewers. Preserve
	// text resolution and trade some motion for a lower helper upload.
	if (source === "screen") return participants > 25 ? largeScreen : screen;
	if (cameras > 36) return { width: 160, height: 90, fps: 6, bitrate: 45_000 };
	if (cameras > 25) return { width: 192, height: 108, fps: 8, bitrate: 65_000 };
	if (cameras > 16)
		return { width: 256, height: 144, fps: 10, bitrate: 90_000 };
	if (cameras > 8)
		return { width: 320, height: 180, fps: 12, bitrate: 140_000 };
	if (cameras > 3)
		return { width: 480, height: 270, fps: 15, bitrate: 240_000 };
	return camera;
}

// A slow receiver can switch to an ordinary RTP stream. Keep its sender
// within the same grid budget on browsers with parameter support.
export async function limitCamera(sender: RTCRtpSender, cameras: number) {
	const track = sender.track;
	if (!track) return;
	try {
		const params = sender.getParameters();
		const encoding = params.encodings[0];
		if (!encoding) return;
		const profile = videoProfile("camera", cameras);
		if (cameras <= 3) {
			if (encoding.maxBitrate === undefined) return;
			delete encoding.maxBitrate;
			delete encoding.maxFramerate;
			encoding.scaleResolutionDownBy = 1;
		} else {
			const { width = camera.width, height = camera.height } =
				track.getSettings();
			const scale = Math.max(1, width / profile.width, height / profile.height);
			if (
				encoding.maxBitrate === profile.bitrate &&
				encoding.scaleResolutionDownBy === scale
			)
				return;
			encoding.maxBitrate = profile.bitrate;
			encoding.maxFramerate = profile.fps;
			encoding.scaleResolutionDownBy = scale;
		}
		await sender.setParameters(params);
	} catch {
		// Browsers with read-only encoding parameters retain native adaptation.
	}
}

// Only use browsers that can read captured frames without depending on a
// visible tab or polling a hidden <video>. Others keep the native sender.
const Processor = (
	globalThis as typeof globalThis & {
		MediaStreamTrackProcessor?: new (init: {
			track: MediaStreamTrack;
		}) => { readable: ReadableStream<VideoFrame> };
	}
).MediaStreamTrackProcessor;

export function canEncode() {
	return (
		!!Processor &&
		typeof VideoEncoder === "function" &&
		!!globalThis.crypto?.subtle
	);
}

export function canDecode() {
	return (
		typeof VideoDecoder === "function" &&
		!!globalThis.crypto?.subtle &&
		typeof HTMLCanvasElement.prototype.captureStream === "function"
	);
}

export function encodeVideo(
	source: VideoSource,
	cameras: number,
	track: MediaStreamTrack,
	output: (
		seq: number,
		key: boolean,
		hash: string,
		bytes: Uint8Array<ArrayBuffer>,
	) => void,
	fail: () => void,
	backlogged: (seq: number, fps: number) => boolean,
	participants: number,
) {
	if (!Processor) throw new Error("No video frame reader");
	const { width = 1280, height = 720 } = track.getSettings();
	let profile = videoProfile(source, cameras, participants);
	let seq = 0;
	let pending = 0;
	let sending = Promise.resolve();
	let keyAt = -Infinity;
	let last = -Infinity;
	let latest: VideoFrame | undefined;
	let stopped = false;
	const encoder = new VideoEncoder({
		error: fail,
		output(chunk) {
			if (stopped) return;
			if (!chunk.byteLength || chunk.byteLength > frameLimit || pending >= 4)
				return fail();
			const bytes = new Uint8Array(chunk.byteLength);
			chunk.copyTo(bytes);
			pending++;
			sending = sending
				.then(async () => {
					if (stopped) return;
					const hash = await fingerprint(bytes);
					pending--;
					if (!stopped) output(seq++, chunk.type === "key", hash, bytes);
				})
				.catch(fail);
		},
	});
	function configure() {
		const scale = Math.min(1, profile.width / width, profile.height / height);
		encoder.configure({
			codec,
			width: 2 * Math.max(1, Math.round((width * scale) / 2)),
			height: 2 * Math.max(1, Math.round((height * scale) / 2)),
			framerate: profile.fps,
			bitrate: profile.bitrate,
			latencyMode: "realtime",
		});
		keyAt = -Infinity;
	}
	configure();
	// Reading from a clone keeps cancellation independent of the browser's
	// shared track and the native RTP fallback.
	const clone = track.clone();
	let reader: ReadableStreamDefaultReader<VideoFrame>;
	try {
		reader = new Processor({ track: clone }).readable.getReader();
	} catch (error) {
		clone.stop();
		encoder.close();
		throw error;
	}
	function encode() {
		const now = performance.now();
		if (
			!latest ||
			pending >= 2 ||
			now - last < 1000 / profile.fps - 2 ||
			encoder.encodeQueueSize >= 2 ||
			(source === "camera" &&
				now - keyAt < 1000 &&
				backlogged(seq, profile.fps))
		)
			return;
		const frame = new VideoFrame(latest, { timestamp: Math.round(now * 1000) });
		try {
			const keyFrame = now - keyAt >= 1000;
			encoder.encode(frame, { keyFrame });
			if (keyFrame) keyAt = now;
			last = now;
		} finally {
			frame.close();
		}
	}
	async function read() {
		while (!stopped) {
			const { value, done } = await reader.read();
			if (done || stopped) {
				value?.close();
				if (!stopped) fail();
				return;
			}
			latest?.close();
			latest = value;
			encode();
		}
	}
	void read().catch(fail);
	// Static windows may produce no new frames for several seconds.
	const refresh = window.setInterval(() => {
		try {
			if (track.muted || track.readyState !== "live") return fail();
			if (source === "screen" && performance.now() - last >= 1000) encode();
		} catch {
			fail();
		}
	}, 1000);
	return {
		update(count: number) {
			const next = videoProfile(source, count, participants);
			if (stopped || profile.bitrate === next.bitrate) return;
			profile = next;
			try {
				configure();
			} catch {
				fail();
			}
		},
		stop() {
			stopped = true;
			window.clearInterval(refresh);
			latest?.close();
			void reader.cancel().catch(() => {});
			clone.stop();
			if (encoder.state !== "closed") encoder.close();
		},
	};
}

export function decodeVideo(
	source: VideoSource,
	rendered: (track: MediaStreamTrack, seq: number) => void,
	fail: () => void,
) {
	const canvas = document.createElement("canvas");
	const ctx = canvas.getContext("2d", { alpha: false });
	if (!ctx) throw new Error("Cannot draw video");
	const { width, height, fps } = source === "camera" ? camera : screen;
	let track: MediaStreamTrack | undefined;
	const decoder = new VideoDecoder({
		error: fail,
		output(frame) {
			try {
				if (frame.displayWidth > width || frame.displayHeight > height)
					return fail();
				if (
					canvas.width !== frame.displayWidth ||
					canvas.height !== frame.displayHeight
				) {
					canvas.width = frame.displayWidth;
					canvas.height = frame.displayHeight;
				}
				track ??= canvas.captureStream(fps).getVideoTracks()[0];
				if (!track || track.readyState !== "live") return fail();
				ctx.drawImage(frame, 0, 0);
				rendered(track, Math.round((frame.timestamp * fps) / 1_000_000));
			} catch {
				fail();
			} finally {
				frame.close();
			}
		},
	});
	decoder.configure({ codec, optimizeForLatency: true });
	return {
		write(seq: number, key: boolean, data: Uint8Array<ArrayBuffer>) {
			if (decoder.decodeQueueSize > 6) return fail();
			decoder.decode(
				new EncodedVideoChunk({
					type: key ? "key" : "delta",
					timestamp: Math.round((seq * 1_000_000) / fps),
					data,
				}),
			);
		},
		stop() {
			if (decoder.state !== "closed") decoder.close();
			track?.stop();
		},
	};
}
