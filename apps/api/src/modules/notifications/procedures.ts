import { os } from "#/core/procedure.ts";
import { runInWorkspace } from "#/engine/client.ts";

export const notifications = {
	list: os.notifications.list.handler(({ input, context: { ctx } }) =>
		runInWorkspace(ctx, "notifications.list", input),
	),
	markRead: os.notifications.markRead.handler(({ input, context: { ctx } }) =>
		runInWorkspace(ctx, "notifications.markRead", input),
	),
	preferences: os.notifications.preferences.handler(
		({ input, context: { ctx } }) =>
			runInWorkspace(ctx, "notifications.preferences", input),
	),
	setPreference: os.notifications.setPreference.handler(
		({ input, context: { ctx } }) =>
			runInWorkspace(ctx, "notifications.setPreference", input),
	),
};
