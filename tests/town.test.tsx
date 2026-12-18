// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
} from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { TownButton } from "#/components/live-room.tsx";
import { Toaster } from "#/components/ui/sonner.tsx";
import { CallContext, useCall } from "#/hooks/use-call.ts";
import { channelId } from "#/lib/model.ts";
import { townIceServers } from "#/server/turn.ts";

const origin = {
	id: channelId.parse("general"),
	name: "General",
	slug: "general",
	restricted: false,
};
let workspace = { id: "studio", user: { id: "alex" }, channels: [origin] };
vi.mock("@tanstack/react-router", () => ({
	useMatches: ({ select }: { select: (matches: unknown[]) => unknown }) =>
		select([{ loaderData: { workspace } }]),
}));

const send = vi.fn();
const close = vi.fn();
let socket: Socket;
class Socket {
	static OPEN = 1;
	readyState = 1;
	send = send;
	close = close;
	onmessage?: (event: { data: string }) => void;
	onclose?: (event: { code: number }) => void;
	constructor(readonly url: URL) {
		socket = this;
	}
}

function device() {
	const track = {
		enabled: true,
		stop: vi.fn(),
		onended: null as null | (() => void),
	};
	const stream = {
		getTracks: () => [track],
		getAudioTracks: () => [track],
		getVideoTracks: () => [track],
	};
	return { track, stream };
}

function Town() {
	const call = useCall();
	return (
		<CallContext value={call}>
			<TownButton mode="composer" channel={origin} />

			{call.channel && (
				<button type="button" onClick={call.leave}>
					Leave
				</button>
			)}
			{call.self && (
				<>
					<button type="button" onClick={call.toggleMute}>
						Mute
					</button>
					<button type="button" onClick={() => call.toggleVideo("camera")}>
						Camera
					</button>
					<button type="button" onClick={() => call.toggleVideo("screen")}>
						Screen
					</button>
				</>
			)}
			<Toaster theme="light" />
		</CallContext>
	);
}

function setup() {
	const mic = device(),
		camera = device(),
		display = device();
	const getUserMedia = vi.fn(async ({ audio }) =>
		audio ? mic.stream : camera.stream,
	);
	const getDisplayMedia = vi.fn(async () => display.stream);
	vi.stubGlobal("navigator", {
		mediaDevices: { getUserMedia, getDisplayMedia },
	});
	vi.stubGlobal("WebSocket", Socket);
	vi.stubGlobal("RTCPeerConnection", class {});
	const client = new QueryClient();
	const view = () => (
		<QueryClientProvider client={client}>
			<Town />
		</QueryClientProvider>
	);
	const { rerender } = render(view());
	return {
		mic,
		camera,
		display,
		getUserMedia,
		getDisplayMedia,
		navigate: () => rerender(view()),
	};
}

afterEach(() => {
	cleanup();
	vi.unstubAllGlobals();
	vi.clearAllMocks();
	workspace = { ...workspace, id: "studio" };
});

test("Town stays on the original channel and releases all devices on revocation", async () => {
	const { mic, camera, display, getUserMedia, getDisplayMedia, navigate } =
		setup();
	expect(screen.getAllByRole("button")).toHaveLength(1);
	expect(getUserMedia).not.toHaveBeenCalled();
	fireEvent.click(screen.getByText("Start Town"));
	await act(async () => {});
	expect(socket.url.searchParams.get("channel")).toBe(origin.id);
	expect(send).toHaveBeenCalledWith(JSON.stringify({ type: "start" }));
	expect(getUserMedia).toHaveBeenCalledExactlyOnceWith({ audio: true });
	expect(getDisplayMedia).not.toHaveBeenCalled();
	act(() =>
		socket.onmessage?.({
			data: JSON.stringify({
				type: "town",
				count: 1,
				postId: 5,
				self: "4add5a64-f981-4f43-9158-230b4414e149",
				peers: [
					{
						id: "4add5a64-f981-4f43-9158-230b4414e149",
						name: "Alex",
						muted: false,
						camera: false,
						screen: false,
					},
				],
			}),
		}),
	);
	fireEvent.click(screen.getByText("Mute"));
	fireEvent.click(screen.getByText("Camera"));
	fireEvent.click(screen.getByText("Screen"));
	await act(async () => {});
	expect(mic.track.enabled).toBe(false);
	expect(send).toHaveBeenCalledWith(
		JSON.stringify({ type: "video", source: "screen", enabled: true }),
	);
	workspace = {
		...workspace,
		channels: [origin, { ...origin, id: channelId.parse("design") }],
	};
	navigate();
	expect(close).not.toHaveBeenCalled();
	expect(getUserMedia).toHaveBeenCalledTimes(2);
	expect(getDisplayMedia).toHaveBeenCalledOnce();
	act(() => display.track.onended?.());
	expect(send).toHaveBeenCalledWith(
		JSON.stringify({ type: "video", source: "screen", enabled: false }),
	);
	expect(camera.track.stop).not.toHaveBeenCalled();
	act(() => socket.onclose?.({ code: 4003 }));
	expect(
		(await screen.findByText(/no longer have access/)).closest(
			'[data-type="error"]',
		),
	).toBeTruthy();
	for (const item of [mic, camera, display])
		expect(item.track.stop).toHaveBeenCalledOnce();
	expect(close).toHaveBeenCalledOnce();
});

test("leaving while a permission prompt is open never posts a Town", async () => {
	const { mic, getUserMedia } = setup();
	let resolve!: (stream: typeof mic.stream) => void;
	getUserMedia.mockReturnValueOnce(
		new Promise((done) => {
			resolve = done;
		}),
	);
	fireEvent.click(screen.getByText("Start Town"));
	fireEvent.click(screen.getByText("Leave"));
	await act(async () => resolve(mic.stream));
	expect(mic.track.stop).toHaveBeenCalledOnce();
	expect(send).not.toHaveBeenCalledWith(JSON.stringify({ type: "start" }));
});

test("switching workspaces stops a pending or active microphone", async () => {
	const { mic, navigate } = setup();
	fireEvent.click(screen.getByText("Start Town"));
	await act(async () => {});
	workspace = { ...workspace, id: "another" };
	navigate();
	expect(mic.track.stop).toHaveBeenCalledOnce();
	expect(close).toHaveBeenCalledOnce();
});

test("TURN is optional and only the temporary credentials reach the client", async () => {
	const servers = [
		{
			urls: ["turns:turn.cloudflare.com:443?transport=tcp"],
			username: "temp",
			credential: "short-lived",
		},
	];
	const fetch = vi.fn(async () =>
		Response.json({ iceServers: servers, secret: "ignored" }),
	);
	vi.stubGlobal("fetch", fetch);
	expect(await townIceServers({})).toBeUndefined();
	expect(fetch).not.toHaveBeenCalled();
	expect(
		await townIceServers({
			TURN_KEY_ID: "test",
			TURN_KEY_API_TOKEN: "private",
		}),
	).toEqual(servers);
	expect(fetch).toHaveBeenCalledExactlyOnceWith(
		"https://rtc.live.cloudflare.com/v1/turn/keys/test/credentials/generate-ice-servers",
		expect.objectContaining({
			method: "POST",
			headers: expect.objectContaining({ Authorization: "Bearer private" }),
		}),
	);
});

test("a malformed roster closes the call once and releases the microphone", async () => {
	const { mic } = setup();
	fireEvent.click(screen.getByText("Start Town"));
	await act(async () => {});
	act(() => socket.onmessage?.({ data: '{"type":"town","self":"invalid"}' }));
	expect(
		(await screen.findByText(/disconnected/)).closest('[data-type="error"]'),
	).toBeTruthy();
	expect(mic.track.stop).toHaveBeenCalledOnce();
	act(() => socket.onclose?.({ code: 1000 }));
	expect(close).toHaveBeenCalledOnce();
	expect(mic.track.stop).toHaveBeenCalledOnce();
});

test("pongs keep the call alive until the server stops responding", async () => {
	vi.useFakeTimers();
	try {
		const { mic } = setup();
		fireEvent.click(screen.getByText("Start Town"));
		await act(async () => {});
		act(() => vi.advanceTimersByTime(60_000));
		expect(send).toHaveBeenCalledWith("ping");
		act(() => socket.onmessage?.({ data: "pong" }));
		act(() => vi.advanceTimersByTime(60_000));
		expect(close).not.toHaveBeenCalled();
		act(() => vi.advanceTimersByTime(10_000));
		expect(close).toHaveBeenCalledOnce();
		expect(mic.track.stop).toHaveBeenCalledOnce();
	} finally {
		vi.useRealTimers();
	}
});
