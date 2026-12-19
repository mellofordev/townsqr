import { requireSession, requireWorkspace } from "#/server/context.ts";
import { getEnvValue } from "#/server/env.ts";
import { appError } from "#/server/errors.ts";
import { signTicket } from "#/server/realtime-ticket.ts";
import { os } from "./base.ts";

export const realtime = {
	ticket: os.realtime.ticket.handler(async ({ input, context: { ctx } }) => {
		const { session } = requireSession(ctx);
		const workspace = await requireWorkspace(ctx, { id: input.organizationId });
		const secret = getEnvValue("BETTER_AUTH_SECRET");
		if (!secret)
			throw appError(
				"WORKSPACE_UNAVAILABLE",
				503,
				"Live updates are unavailable.",
			);
		return {
			ticket: await signTicket(secret, {
				organizationId: workspace.id,
				channelId: input.channelId,
				userId: session.userId,
				sessionId: session.id,
			}),
		};
	}),
};
