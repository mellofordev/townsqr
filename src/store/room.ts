import { useQueryClient } from "@tanstack/react-query";
import { createContext, useEffect, useState } from "react";
import { openRoomSocket } from "#/lib/room-socket.ts";
import {
	invalidatePosts,
	refreshDirectMessages,
	userKeys,
	workspaceKeys,
} from "#/store/query-keys.ts";
import type { ChannelId } from "#/types/model.ts";
import type { LiveTown } from "#/types/realtime.ts";
import type { Channel, Workspace } from "#/types/workspace.ts";

export function useRoom(workspace: Workspace, channel: Channel | null) {
	const client = useQueryClient();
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
		let lastSync = Date.now();
		function sync() {
			lastSync = Date.now();
			window.clearTimeout(refresh);
			refresh = undefined;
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
				onOpen() {
					failures = 0;
					// Reconcile the initial read/subscribe gap and any missed events.
					sync();
				},
				onEvent(event) {
					switch (event.type) {
						case "workspace.removed":
							// Drop cached workspace data and load the remaining workspace or onboarding.
							socket.close();
							window.location.replace("/");
							break;
						case "workspace.changed":
							sync();
							break;
						case "dm.changed":
							void refreshDirectMessages(client, userId, workspaceId);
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
							socket = connect();
						},
						backoff + Math.random() * 500,
					);
				},
			});
		}
		let socket = connect();
		const check = window.setInterval(() => {
			const interval = socket.isOpen() ? 120_000 : 10_000;
			if (!document.hidden && Date.now() - lastSync >= interval) sync();
		}, 10_000);
		return () => {
			setTown(null);
			window.clearInterval(check);
			window.clearTimeout(retry);
			window.clearTimeout(refresh);
			socket.close();
		};
	}, [client, userId, workspaceId, channelId]);

	return town?.channelId === channelId ? town : null;
}

export const LiveTownContext = createContext<LiveTown | null>(null);
