import type { ChannelId, WorkspaceId } from "@townsqr/contract/model";
import {
	type Command,
	decodeFrame,
	type RoomEvent,
	roomEvent,
} from "@townsqr/contract/realtime";

type Subscription = {
	workspaceId: WorkspaceId;
	channelId?: ChannelId;
	// Resolves a ticketed WebSocket URL for this workspace and channel.
	connect: (target: {
		organizationId: WorkspaceId;
		channelId: ChannelId | null;
	}) => Promise<string>;
	onOpen: () => void;
	onEvent: (event: RoomEvent) => void;
	onClose: (code: number) => void;
};

export type RoomSocket = ReturnType<typeof openRoomSocket>;

// Feed observers reconnect. A call ends on disconnect and must be rejoined
// explicitly. The transport only owns the frame format and heartbeat.
export function openRoomSocket({
	workspaceId,
	channelId,
	connect,
	onEvent,
	onClose,
	onOpen,
}: Subscription) {
	let ws: WebSocket | null = null;
	let lastSeen = Date.now();
	let closed = false;
	const isOpen = () => !closed && ws?.readyState === WebSocket.OPEN;
	const heartbeat = setInterval(() => {
		if (Date.now() - lastSeen > 65_000) finish(4000);
		else if (isOpen()) ws?.send("ping");
	}, 10_000);

	function close() {
		if (closed) return;
		closed = true;
		clearInterval(heartbeat);
		ws?.close();
	}

	function finish(code: number) {
		if (closed) return;
		close();
		onClose(code);
	}

	connect({ organizationId: workspaceId, channelId: channelId ?? null }).then(
		(url) => {
			if (closed) return;
			const socket = new WebSocket(url);
			ws = socket;
			socket.onopen = () => {
				if (closed) return;
				lastSeen = Date.now();
				onOpen();
			};
			socket.onmessage = ({ data }) => {
				if (closed) return;
				lastSeen = Date.now();
				if (data === "pong") return;
				const event = decodeFrame(roomEvent, data);
				if (!event) return finish(4002);
				onEvent(event);
			};
			socket.onclose = ({ code }) => finish(code);
		},
		() => finish(4001),
	);

	return {
		close,
		isOpen,
		send(command: Command) {
			if (isOpen()) ws?.send(JSON.stringify(command));
		},
	};
}
