import { workspaceId } from "@townsqr/contract/model";
import { afterEach, expect, test, vi } from "vitest";
import { openRoomSocket } from "../src/room-socket.ts";

afterEach(() => {
	vi.useRealTimers();
	vi.unstubAllGlobals();
});

function subscribe(connect: () => Promise<string>) {
	const onClose = vi.fn();
	const onOpen = vi.fn();
	const socket = openRoomSocket({
		workspaceId: workspaceId.parse("studio"),
		connect,
		onClose,
		onOpen,
		onEvent: vi.fn(),
	});
	return { onClose, onOpen, socket };
}

test("a timed out ticket cannot open a second socket after reconnect", async () => {
	vi.useFakeTimers();
	const open = vi.fn();
	vi.stubGlobal("WebSocket", open);
	let resolve!: (value: string) => void;
	const { onClose } = subscribe(
		() =>
			new Promise((done) => {
				resolve = done;
			}),
	);
	await vi.advanceTimersByTimeAsync(15_000);
	expect(onClose).toHaveBeenCalledExactlyOnceWith(4001);
	resolve("wss://example.test");
	await vi.advanceTimersByTimeAsync(60_000);
	expect(open).not.toHaveBeenCalled();
	expect(onClose).toHaveBeenCalledOnce();
	expect(vi.getTimerCount()).toBe(0);
});

test("a failed upgrade releases timers and reports a retryable error once", async () => {
	vi.useFakeTimers();
	vi.stubGlobal(
		"WebSocket",
		class {
			constructor() {
				throw new Error("blocked");
			}
		},
	);
	const { onClose, onOpen } = subscribe(async () => "wss://example.test");
	await vi.advanceTimersByTimeAsync(16_000);
	expect(onClose).toHaveBeenCalledExactlyOnceWith(4001);
	expect(onOpen).not.toHaveBeenCalled();
	expect(vi.getTimerCount()).toBe(0);
});
