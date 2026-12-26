import { os } from "#/core/procedure.ts";
import { runInWorkspace } from "#/engine/client.ts";

export const town = {
	ring: os.town.ring.handler(({ input, context: { ctx } }) =>
		runInWorkspace(ctx, "town.ring", input),
	),
};
