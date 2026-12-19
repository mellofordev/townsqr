import { implement } from "@orpc/server";
import { contract } from "@townsqr/contract/contract";
import { createRequestContext } from "#/server/context.ts";

// Each request resolves its session once. Handlers decide whether they
// require it, so public procedures share the same builder.
export const os = implement(contract)
	.$context<{ headers: Headers }>()
	.use(async ({ context, next }) =>
		next({ context: { ctx: await createRequestContext(context.headers) } }),
	);
