import type { ChannelId, WorkspaceId } from "@townsqr/contract/model";
import { type Command, decodeFrame } from "@townsqr/contract/realtime";
import {
	type ServerEvent,
	type SyncCommand,
	serverEvent,
} from "@townsqr/contract/sync";

type Subscription = {
	workspaceId: WorkspaceId;
	channelId?: ChannelId;
	connect: (target: {
		organizationId: WorkspaceId;
		channelId: ChannelId | null;
	}) => Promise<string>;
	onOpen: () => void;
	onEvent: (event: ServerEvent) => void;
	onClose: (code: number) => void;
};

export type RoomSocket = ReturnType<typeof openRoomSocket>;

// The workspace socket reconnects. A call ends on disconnect and must be
// rejoined explicitly. The transport only owns the frame format and heartbeat.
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
	const isOpen = () =>
		!closed && ws !== null && ws.readyState === WebSocket.OPEN;
	// A stalled ticket or upgrade must not hold a pending join for a full heartbeat cycle.
	const opening = setTimeout(() => {
		if (!isOpen()) finish(4001);
	}, 15_000);
	const heartbeat = setInterval(() => {
		if (Date.now() - lastSeen > 65_000) finish(4000);
		else if (isOpen()) ws?.send("ping");
	}, 10_000);

	function close() {
		if (closed) return;
		closed = true;
		clearTimeout(opening);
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
			let socket: WebSocket;
			try {
				socket = new WebSocket(url);
			} catch {
				return finish(4001);
			}
			ws = socket;
			socket.onopen = () => {
				if (closed) return;
				clearTimeout(opening);
				lastSeen = Date.now();
				onOpen();
			};
			socket.onmessage = ({ data }) => {
				if (closed) return;
				lastSeen = Date.now();
				if (data === "pong") return;
				const event = decodeFrame(serverEvent, data);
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
		send(command: Command | SyncCommand) {
			if (isOpen()) ws?.send(JSON.stringify(command));
		},
	};
}
