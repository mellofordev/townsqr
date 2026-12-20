declare module "cloudflare:workers" {
	export const env: import("#/server/env.ts").AppEnv;
	export function waitUntil(promise: Promise<unknown>): void;
}
