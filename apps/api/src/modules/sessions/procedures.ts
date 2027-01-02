import { os } from "#/core/procedure.ts";
import { runInWorkspace } from "#/engine/client.ts";

const { sessions: on } = os;

export const sessions = {
	list: on.list.handler(({ input, context: { ctx } }) =>
		runInWorkspace(ctx, "sessions.list", input),
	),
	get: on.get.handler(({ input, context: { ctx } }) =>
		runInWorkspace(ctx, "sessions.get", input),
	),
	start: on.start.handler(({ input, context: { ctx } }) =>
		runInWorkspace(ctx, "sessions.start", input),
	),
	send: on.send.handler(({ input, context: { ctx } }) =>
		runInWorkspace(ctx, "sessions.send", input),
	),
	rename: on.rename.handler(({ input, context: { ctx } }) =>
		runInWorkspace(ctx, "sessions.rename", input),
	),
	setProject: on.setProject.handler(({ input, context: { ctx } }) =>
		runInWorkspace(ctx, "sessions.setProject", input),
	),
	markRead: on.markRead.handler(({ input, context: { ctx } }) =>
		runInWorkspace(ctx, "sessions.markRead", input),
	),
	stop: on.stop.handler(({ input, context: { ctx } }) =>
		runInWorkspace(ctx, "sessions.stop", input),
	),
	remove: on.remove.handler(({ input, context: { ctx } }) =>
		runInWorkspace(ctx, "sessions.remove", input),
	),
	steps: on.steps.handler(({ input, context: { ctx } }) =>
		runInWorkspace(ctx, "sessions.steps", input),
	),
};
