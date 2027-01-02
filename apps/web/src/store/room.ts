import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { createStore, useStore } from "@tanstack/react-store";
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
import { useEffect, useEffectEvent, useRef } from "react";
import { connectRealtime } from "#/lib/api.ts";

type Room = {
	town: (LiveTown & { channelId: ChannelId }) | null;
	presence: PresenceSnapshot | null;
};

// Live state that no query holds. Workspace sync writes it.
const room = createStore<Room>({ town: null, presence: null });

export function useLiveTown(channelId: ChannelId | null) {
	return useStore(room, ({ town }) =>
		town?.channelId === channelId ? town : null,
	);
}

export function useWatchedTown() {
	return useStore(room, ({ town }) => town);
}

export function useLivePresence(memberId: string) {
	return useStore(room, ({ presence }) => presence?.[memberId]);
}

export function useWorkspaceSync(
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
	const notify = useEffectEvent(onNotification);
	const watchChannel = useEffectEvent(() => sync.current?.subscribe(channelId));

	useEffect(() => {
		const current = openWorkspaceSync({
			client,
			userId,
			workspaceId,
			connect: connectRealtime,
			onTown: (town) => room.setState((state) => ({ ...state, town })),
			onPresence: (presence) =>
				room.setState((state) => ({ ...state, presence })),
			onNotification: (notification) => notify(notification),
			onRemoved() {
				client.removeQueries({ queryKey: userKeys(userId).workspace });
				void router.navigate({ to: "/", replace: true });
			},
		});
		sync.current = current;
		watchChannel();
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
			room.setState(() => ({ town: null, presence: null }));
		};
	}, [client, router, userId, workspaceId]);

	// Switching channel keeps the socket and only changes which Town it watches.
	useEffect(() => {
		sync.current?.subscribe(channelId);
	}, [channelId]);
}
