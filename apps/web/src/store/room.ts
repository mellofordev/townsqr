import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { userKeys } from "@townsqr/client/query-keys";
import {
	openWorkspaceSync,
	type WorkspaceSync,
} from "@townsqr/client/sync/engine";
import type { ChannelId } from "@townsqr/contract/model";
import type { Notification } from "@townsqr/contract/notifications";
import type { PresenceSnapshot } from "@townsqr/contract/presence";
import type { LiveTown } from "@townsqr/contract/realtime";
import type { Channel, Workspace } from "@townsqr/contract/workspace";
import { createContext, useEffect, useRef, useState } from "react";
import { connectRealtime } from "#/lib/api.ts";

export function useRoom(
	workspace: Workspace,
	channel: Channel | null,
	onNotification: (notification: Notification) => void,
) {
	const client = useQueryClient();
	const router = useRouter();
	const userId = workspace.user.id;
	const workspaceId = workspace.id;
	const channelId = channel?.id ?? null;
	const sync = useRef<WorkspaceSync | null>(null);
	const watched = useRef(channelId);
	watched.current = channelId;
	const notified = useRef(onNotification);
	notified.current = onNotification;
	const [town, setTown] = useState<
		(LiveTown & { channelId: ChannelId }) | null
	>(null);
	const [presence, setPresence] = useState<PresenceSnapshot | null>(null);

	useEffect(() => {
		const current = openWorkspaceSync({
			client,
			userId,
			workspaceId,
			connect: connectRealtime,
			onTown: setTown,
			onPresence: setPresence,
			onNotification: (notification) => notified.current(notification),
			onRemoved() {
				client.removeQueries({ queryKey: userKeys(userId).workspace });
				void router.navigate({ to: "/", replace: true });
			},
		});
		sync.current = current;
		current.subscribe(watched.current);
		function resume() {
			if (!document.hidden) current.resume();
		}
		document.addEventListener("visibilitychange", resume);
		window.addEventListener("online", resume);
		return () => {
			document.removeEventListener("visibilitychange", resume);
			window.removeEventListener("online", resume);
			current.close();
			sync.current = null;
			setTown(null);
			setPresence(null);
		};
	}, [client, router, userId, workspaceId]);

	// Switching channel keeps the socket and only changes which Town it watches.
	useEffect(() => {
		sync.current?.subscribe(channelId);
	}, [channelId]);

	return {
		town: town?.channelId === channelId ? town : null,
		presence,
	};
}

export const LiveTownContext = createContext<LiveTown | null>(null);
