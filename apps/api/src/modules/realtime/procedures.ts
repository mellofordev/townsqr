import { requireSession } from "#/core/context.ts";
import { getEnvValue } from "#/core/env.ts";
import { appError } from "#/core/errors.ts";
import { os } from "#/core/procedure.ts";
import { signTicket } from "#/modules/realtime/ticket.ts";
import { requireWorkspace } from "#/modules/workspaces/membership.ts";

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
