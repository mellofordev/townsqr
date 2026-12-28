import {
	type CustomStatus,
	currentStatus,
	type PresenceSnapshot,
} from "@townsqr/contract/presence";
import { createContext, useContext } from "react";
import { useNow } from "#/hooks/use-now.ts";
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
	const presence = live ?? (self ? workspace.user.presence : null);
	const status = useNow((now) =>
		currentStatus(presence ? presence.status : saved, now),
	);
	if (!presence) return { availability: "offline", status };
	return { availability: presence.away ? "away" : "online", status };
}
