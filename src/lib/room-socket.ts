import type { ChannelId, WorkspaceId } from "#/types/model.ts";
import {
	type Command,
	decodeFrame,
	type RoomEvent,
	roomEvent,
} from "#/types/realtime.ts";

type Subscription = {
	workspaceId: WorkspaceId;
	channelId?: ChannelId;
	onOpen: () => void;
	onEvent: (event: RoomEvent) => void;
	onClose: (code: number) => void;
};

// Feed observers reconnect. A call ends on disconnect and must be rejoined
// explicitly. The transport only owns the frame format and heartbeat.
export function openRoomSocket({
	workspaceId,
	channelId,
	onEvent,
	onClose,
	onOpen,
}: Subscription) {
	const url = new URL("/api/realtime", window.location.href);
	url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
	url.searchParams.set("workspace", workspaceId);
	if (channelId) url.searchParams.set("channel", channelId);
	const ws = new WebSocket(url);
	let lastSeen = Date.now();
	let closed = false;
	const isOpen = () => !closed && ws.readyState === WebSocket.OPEN;
	const heartbeat = window.setInterval(() => {
		if (Date.now() - lastSeen > 65_000) finish(4000);
		else if (isOpen()) ws.send("ping");
	}, 10_000);

	function close() {
		if (closed) return;
		closed = true;
		window.clearInterval(heartbeat);
		ws.close();
	}

	function finish(code: number) {
		if (closed) return;
		close();
		onClose(code);
	}

	ws.onopen = () => {
		if (closed) return;
		lastSeen = Date.now();
		onOpen();
	};
	ws.onmessage = ({ data }) => {
		if (closed) return;
		lastSeen = Date.now();
		if (data === "pong") return;
		const event = decodeFrame(roomEvent, data);
		if (!event) return finish(4002);
		onEvent(event);
	};
	ws.onclose = ({ code }) => finish(code);
	return {
		close,
		isOpen,
		send(command: Command) {
			if (isOpen()) ws.send(JSON.stringify(command));
		},
	};
}
