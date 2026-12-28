import { type CustomStatus, currentStatus } from "@townsqr/contract/presence";
import { useNow } from "./clock.ts";
import { useLivePresence } from "./room.ts";
import { useWorkspace } from "./workspace.ts";

export type Availability = "online" | "away" | "offline";

export function usePresence(
	memberId: string | null,
	saved: CustomStatus | null = null,
): { availability: Availability; status: CustomStatus | null } {
	const workspace = useWorkspace();
	const self = memberId === null || memberId === workspace.user.memberId;
	const live = useLivePresence(memberId ?? workspace.user.memberId);
	const presence = live ?? (self ? workspace.user.presence : null);
	const status = useNow((now) =>
		currentStatus(presence ? presence.status : saved, now),
	);
	if (!presence) return { availability: "offline", status };
	return { availability: presence.away ? "away" : "online", status };
}
