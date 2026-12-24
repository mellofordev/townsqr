declare module "cloudflare:workers" {
	export const env: import("#/core/env.ts").AppEnv;
	export function waitUntil(promise: Promise<unknown>): void;
	export abstract class DurableObject<Env = unknown> {
		protected ctx: import("@cloudflare/workers-types").DurableObjectState;
		protected env: Env;
		constructor(
			ctx: import("@cloudflare/workers-types").DurableObjectState,
			env: Env,
		);
	}
}
