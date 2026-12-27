import { z } from "zod";
import { memberId } from "./model.ts";

export const customStatus = z.object({
	emoji: z.string().trim().min(1).max(16).nullable(),
	text: z.string().trim().min(1).max(100),
	clearAt: z.int().positive().nullable(),
});
export type CustomStatus = z.infer<typeof customStatus>;

export const presence = z.object({
	away: z.boolean(),
	status: customStatus.nullable(),
});
export type Presence = z.infer<typeof presence>;

export const presenceChange = z.object({
	away: z.boolean().optional(),
	status: customStatus.nullable().optional(),
});
export type PresenceChange = z.infer<typeof presenceChange>;

export const noPresence: Presence = { away: false, status: null };

// Members with an open workspace socket. Everyone else is offline.
export const presenceSnapshot = z.record(memberId, presence);
export type PresenceSnapshot = z.infer<typeof presenceSnapshot>;

export function currentStatus(status: CustomStatus | null, now = Date.now()) {
	return status && (status.clearAt === null || status.clearAt > now)
		? status
		: null;
}
