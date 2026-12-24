import type { QueryClient } from "@tanstack/react-query";
import type { ChannelId, WorkspaceId } from "@townsqr/contract/model";
import type { LiveTown } from "@townsqr/contract/realtime";
import type { Change } from "@townsqr/contract/sync";
import {
	invalidatePosts,
	refreshDerived,
	refreshDirectMessages,
	userKeys,
	workspaceKeys,
} from "../query-keys.ts";
import { openRoomSocket, type RoomSocket } from "../room-socket.ts";
import { applyChange, type FollowUp } from "./apply.ts";

type Options = {
	client: QueryClient;
	userId: string;
	workspaceId: WorkspaceId;
	connect: Parameters<typeof openRoomSocket>[0]["connect"];
	onTown: (town: (LiveTown & { channelId: ChannelId }) | null) => void;
	onRemoved: () => void;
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
}: Options) {
	const scope = { userId, workspaceId };
	let seq: number | null = null;
	let channelId: ChannelId | null = null;
	let socket: RoomSocket | null = null;
	let retry: ReturnType<typeof setTimeout> | undefined;
	let derived: ReturnType<typeof setTimeout> | undefined;
	let failures = 0;
	let closed = false;

	function everything() {
		const keys = workspaceKeys(userId, workspaceId);
		void client.invalidateQueries({ queryKey: userKeys(userId).workspace });
		void client.invalidateQueries({ queryKey: keys.access });
		void client.invalidateQueries({ queryKey: keys.mentions });
		void invalidatePosts(client, userId, workspaceId);
		void refreshDirectMessages(client, userId, workspaceId);
	}

	function follow(followUps: FollowUp[]) {
		if (followUps.includes("everything")) return everything();
		if (!followUps.includes("derived")) return;
		derived ??= setTimeout(() => {
			derived = undefined;
			void refreshDerived(client, userId, workspaceId);
		}, 500);
	}

	function apply(changes: Change[]) {
		follow(changes.map((change) => applyChange(client, scope, change)));
	}

	function open() {
		const current = openRoomSocket({
			workspaceId,
			connect,
			onOpen() {
				failures = 0;
				current.send({ type: "hello", since: seq, channelId });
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
					case "workspace.removed":
						close();
						onRemoved();
						break;
				}
			},
			onClose(code) {
				onTown(null);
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
		clearTimeout(derived);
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
