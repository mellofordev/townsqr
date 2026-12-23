declare module "cloudflare:workers" {
	export const env: import("#/core/env.ts").AppEnv;
	export function waitUntil(promise: Promise<unknown>): void;
}
