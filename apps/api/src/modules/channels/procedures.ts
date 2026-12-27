import { os } from "#/core/procedure.ts";
import { runInWorkspace } from "#/engine/client.ts";

export const channels = {
	create: os.channels.create.handler(({ input, context: { ctx } }) =>
		runInWorkspace(ctx, "channels.create", input),
	),
	rename: os.channels.rename.handler(({ input, context: { ctx } }) =>
		runInWorkspace(ctx, "channels.rename", input),
	),
	setIcon: os.channels.setIcon.handler(({ input, context: { ctx } }) =>
		runInWorkspace(ctx, "channels.setIcon", input),
	),
	remove: os.channels.remove.handler(({ input, context: { ctx } }) =>
		runInWorkspace(ctx, "channels.remove", input),
	),
	access: os.channels.access.handler(({ input, context: { ctx } }) =>
		runInWorkspace(ctx, "channels.access", input),
	),
	setMemberAccess: os.channels.setMemberAccess.handler(
		({ input, context: { ctx } }) =>
			runInWorkspace(ctx, "channels.setMemberAccess", input),
	),
	updateAccess: os.channels.updateAccess.handler(
		({ input, context: { ctx } }) =>
			runInWorkspace(ctx, "channels.updateAccess", input),
	),
};
