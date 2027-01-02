import type { QueryClient } from "@tanstack/react-query";
import type { ChannelId, WorkspaceId } from "@townsqr/contract/model";
import type { Notification } from "@townsqr/contract/notifications";
import type { PresenceSnapshot } from "@townsqr/contract/presence";
import type { LiveTown } from "@townsqr/contract/realtime";
import type { Change } from "@townsqr/contract/sync";
import {
	invalidatePosts,
	refreshDirectMessages,
	refreshFiles,
	userKeys,
	workspaceKeys,
} from "../query-keys.ts";
import { openRoomSocket, type RoomSocket } from "../room-socket.ts";
import { addSteps } from "../sessions.ts";
import { applyChange, type FollowUp } from "./apply.ts";

type Options = {
	client: QueryClient;
	userId: string;
	workspaceId: WorkspaceId;
	connect: Parameters<typeof openRoomSocket>[0]["connect"];
	onTown: (town: (LiveTown & { channelId: ChannelId }) | null) => void;
	onRemoved: () => void;
	onPresence?: (members: PresenceSnapshot | null) => void;
	onNotification?: (notification: Notification) => void;
};

export type WorkspaceSync = ReturnType<typeof openWorkspaceSync>;

// One socket per workspace for every screen. It remembers the last change it
// applied, so a reconnect only fetches what it missed.
export function openWorkspaceSync({
	client,
	userId,
	workspaceId,
	connect,
	onTown,
	onRemoved,
	onPresence,
	onNotification,
}: Options) {
	const scope = { userId, workspaceId };
	let seq: number | null = null;
	let channelId: ChannelId | null = null;
	let socket: RoomSocket | null = null;
	let retry: ReturnType<typeof setTimeout> | undefined;
	let failures = 0;
	let closed = false;

	function everything() {
		const keys = workspaceKeys(userId, workspaceId);
		void client.invalidateQueries({ queryKey: userKeys(userId).workspace });
		void client.invalidateQueries({ queryKey: keys.access });
		void client.invalidateQueries({ queryKey: keys.mentions });
		void client.invalidateQueries({ queryKey: keys.reactors });
		void client.invalidateQueries({ queryKey: keys.notifications });
		void client.invalidateQueries({ queryKey: keys.sessions });
		void invalidatePosts(client, userId, workspaceId);
		void refreshDirectMessages(client, userId, workspaceId);
	}

	function apply(changes: Change[]) {
		const stale = new Set<FollowUp>(
			changes.flatMap((change) => applyChange(client, scope, change)),
		);
		if (stale.has("everything")) return everything();
		if (stale.has("files")) void refreshFiles(client, userId, workspaceId);
		if (stale.has("notifications"))
			void client.invalidateQueries({
				queryKey: workspaceKeys(userId, workspaceId).notifications,
			});
	}

	function open() {
		const current = openRoomSocket({
			workspaceId,
			connect,
			onOpen() {
				failures = 0;
				current.send({
					type: "hello",
					since: seq,
					channelId,
					sessions: true,
				});
			},
			onEvent(event) {
				switch (event.type) {
					case "changes":
						apply(event.changes.map((item) => item.change));
						seq = event.seq;
						break;
					case "change":
						apply([event.change]);
						seq = Math.max(seq ?? 0, event.seq);
						if (event.change.kind === "notification.created")
							onNotification?.(event.change.notification);
						break;
					case "reset":
						seq = event.seq;
						everything();
						break;
					case "town":
						if (event.channelId !== channelId) break;
						onTown(
							event.postId && channelId
								? { channelId, postId: event.postId, count: event.count }
								: null,
						);
						break;
					case "session.steps":
						addSteps(client, scope, event);
						break;
					case "presence":
						onPresence?.(event.members);
						break;
					case "workspace.removed":
						close();
						onRemoved();
						break;
				}
			},
			onClose(code) {
				onTown(null);
				onPresence?.(null);
				if (closed) return;
				if (code === 4003) everything();
				const backoff = Math.min(30_000, 750 * 2 ** failures++);
				retry = setTimeout(reconnect, backoff + Math.random() * 500);
			},
		});
		socket = current;
	}

	function reconnect() {
		clearTimeout(retry);
		retry = undefined;
		if (!closed) open();
	}

	function close() {
		closed = true;
		clearTimeout(retry);
		socket?.close();
	}

	open();
	return {
		close,
		subscribe(next: ChannelId | null) {
			if (next === channelId) return;
			channelId = next;
			onTown(null);
			socket?.send({ type: "subscribe", channelId });
		},
		// A background tab may sit out a long backoff. Retry as soon as it
		// is visible or the network returns.
		resume() {
			if (retry !== undefined) reconnect();
		},
	};
}
