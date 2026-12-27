import {
	type CustomStatus,
	currentStatus,
	type PresenceSnapshot,
} from "@townsqr/contract/presence";
import { createContext, useContext } from "react";
import { useWorkspace } from "./workspace.ts";

export const PresenceContext = createContext<PresenceSnapshot | null>(null);

export type Availability = "online" | "away" | "offline";

export function usePresence(
	memberId: string | null,
	saved: CustomStatus | null = null,
): { availability: Availability; status: CustomStatus | null } {
	const workspace = useWorkspace();
	const members = useContext(PresenceContext);
	const self = memberId === null || memberId === workspace.user.memberId;
	const live = members?.[memberId ?? workspace.user.memberId];
	if (self) {
		const presence = live ?? workspace.user.presence;
		return {
			availability: presence.away ? "away" : "online",
			status: currentStatus(presence.status),
		};
	}
	if (!live) return { availability: "offline", status: currentStatus(saved) };
	return {
		availability: live.away ? "away" : "online",
		status: currentStatus(live.status),
	};
}
