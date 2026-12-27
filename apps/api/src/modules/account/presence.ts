import {
	currentStatus,
	noPresence,
	type Presence,
	type PresenceChange,
} from "@townsqr/contract/presence";
import { eq } from "drizzle-orm";
import { type RequestContext, requireSession } from "#/core/context.ts";
import type { CoreDatabase } from "#/db/client.ts";
import { userPresence } from "#/db/schema/core.ts";
import { presenceChanged } from "#/engine/client.ts";
import { activeMemberships } from "#/modules/workspaces/membership.ts";

export const presenceFields = {
	away: userPresence.away,
	statusEmoji: userPresence.statusEmoji,
	statusText: userPresence.statusText,
	statusClearAt: userPresence.statusClearAt,
};

type PresenceRow = {
	away: boolean | null;
	statusEmoji: string | null;
	statusText: string | null;
	statusClearAt: Date | null;
};

export function statusFrom(row: PresenceRow) {
	if (!row.statusText) return null;
	return currentStatus({
		emoji: row.statusEmoji,
		text: row.statusText,
		clearAt: row.statusClearAt?.getTime() ?? null,
	});
}

export function presenceFrom(row: PresenceRow | undefined): Presence {
	if (!row) return noPresence;
	return { away: row.away ?? false, status: statusFrom(row) };
}

export async function readPresence(core: CoreDatabase, userId: string) {
	const row = await core
		.select(presenceFields)
		.from(userPresence)
		.where(eq(userPresence.userId, userId))
		.get();
	return presenceFrom(row);
}

export async function savePresence(
	ctx: RequestContext,
	change: PresenceChange,
) {
	const { user } = requireSession(ctx);
	const previous = await readPresence(ctx.core, user.id);
	const next: Presence = {
		away: change.away ?? previous.away,
		status:
			change.status === undefined
				? previous.status
				: currentStatus(change.status),
	};
	const values = {
		away: next.away,
		statusEmoji: next.status?.emoji ?? null,
		statusText: next.status?.text ?? null,
		statusClearAt: next.status?.clearAt ? new Date(next.status.clearAt) : null,
		updatedAt: new Date(),
	};
	await ctx.core
		.insert(userPresence)
		.values({ userId: user.id, ...values })
		.onConflictDoUpdate({ target: userPresence.userId, set: values });
	const memberships = await activeMemberships(ctx.core, user.id);
	await Promise.all(
		memberships.map((workspace) =>
			presenceChanged(ctx.env, workspace.id, workspace.memberId, next),
		),
	);
	return next;
}
