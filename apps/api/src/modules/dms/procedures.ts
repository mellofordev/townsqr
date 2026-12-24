import { os } from "#/core/procedure.ts";
import { runInWorkspace } from "#/engine/client.ts";

export const dms = {
	inbox: os.dms.inbox.handler(({ input, context: { ctx } }) =>
		runInWorkspace(ctx, "dms.inbox", input),
	),
	history: os.dms.history.handler(({ input, context: { ctx } }) =>
		runInWorkspace(ctx, "dms.history", input),
	),
	send: os.dms.send.handler(({ input, context: { ctx } }) =>
		runInWorkspace(ctx, "dms.send", input),
	),
};
