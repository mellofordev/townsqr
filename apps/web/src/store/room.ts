import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import {
	invalidatePosts,
	refreshDirectMessages,
	userKeys,
	workspaceKeys,
} from "@townsqr/client/query-keys";
import { openRoomSocket } from "@townsqr/client/room-socket";
import type { ChannelId } from "@townsqr/contract/model";
import type { LiveTown } from "@townsqr/contract/realtime";
import type { Channel, Workspace } from "@townsqr/contract/workspace";
import { createContext, useEffect, useState } from "react";
import { connectRealtime } from "#/lib/api.ts";

export function useRoom(workspace: Workspace, channel: Channel | null) {
	const client = useQueryClient();
	const router = useRouter();
	const userId = workspace.user.id;
	const workspaceId = workspace.id;
	const channelId = channel?.id;
	const [town, setTown] = useState<
		(LiveTown & { channelId: ChannelId }) | null
	>(null);

	// The feed follows navigation. Call participation stays pinned to the original channel.
	useEffect(() => {
		let failures = 0;
		let retry: number | undefined;
		let refresh: number | undefined;
		let dmRefresh: number | undefined;
		let lastSync = Date.now();
		function sync() {
			lastSync = Date.now();
			window.clearTimeout(refresh);
			refresh = undefined;
			window.clearTimeout(dmRefresh);
			dmRefresh = undefined;
			void client.invalidateQueries({ queryKey: userKeys(userId).workspace });
			const keys = workspaceKeys(userId, workspaceId);
			void client.invalidateQueries({ queryKey: keys.access });
			void client.invalidateQueries({ queryKey: keys.mentions });
			void invalidatePosts(client, userId, workspaceId);
			void refreshDirectMessages(client, userId, workspaceId);
		}
		function connect() {
			return openRoomSocket({
				workspaceId,
				channelId,
				connect: connectRealtime,
				onOpen() {
					failures = 0;
					// Reconcile the initial read/subscribe gap and any missed events.
					sync();
				},
				onEvent(event) {
					switch (event.type) {
						case "workspace.removed":
							socket.close();
							client.removeQueries({ queryKey: userKeys(userId).workspace });
							void router.navigate({ to: "/", replace: true });
							break;
						case "workspace.changed":
							sync();
							break;
						case "dm.changed":
							dmRefresh ??= window.setTimeout(() => {
								dmRefresh = undefined;
								void refreshDirectMessages(client, userId, workspaceId);
							}, 75);
							break;
						case "feed.changed":
							refresh ??= window.setTimeout(() => {
								refresh = undefined;
								void invalidatePosts(client, userId, workspaceId);
							}, 100);
							break;
						case "town":
							setTown(
								event.postId && channelId
									? { channelId, postId: event.postId, count: event.count }
									: null,
							);
							break;
					}
				},
				onClose(code) {
					setTown(null);
					if (code === 4003) sync();
					const backoff = Math.min(30_000, 750 * 2 ** failures++);
					retry = window.setTimeout(
						() => {
							retry = undefined;
							socket = connect();
						},
						backoff + Math.random() * 500,
					);
				},
			});
		}
		let socket = connect();
		// Background tabs may miss both events and heartbeat deadlines. Do not
		// make the reader wait for the next backoff or periodic refresh.
		function resume() {
			if (document.hidden) return;
			if (retry !== undefined) {
				window.clearTimeout(retry);
				retry = undefined;
				socket = connect();
			}
			sync();
		}
		document.addEventListener("visibilitychange", resume);
		window.addEventListener("online", resume);
		const check = window.setInterval(() => {
			const interval = socket.isOpen() ? 120_000 : 10_000;
			if (!document.hidden && Date.now() - lastSync >= interval) sync();
		}, 10_000);
		return () => {
			setTown(null);
			document.removeEventListener("visibilitychange", resume);
			window.removeEventListener("online", resume);
			window.clearInterval(check);
			window.clearTimeout(dmRefresh);
			window.clearTimeout(retry);
			window.clearTimeout(refresh);
			socket.close();
		};
	}, [client, router, userId, workspaceId, channelId]);

	return town?.channelId === channelId ? town : null;
}

export const LiveTownContext = createContext<LiveTown | null>(null);
