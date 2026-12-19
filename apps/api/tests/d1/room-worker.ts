import { fileURLToPath } from "node:url";
import type { Miniflare } from "miniflare";
import { build } from "vite";
import type { AppEnv } from "#/server/env.ts";

// Route the test binding through Miniflare so WebSocketPair, hibernation,
// alarms, attachments and D1 run inside workerd. Only the dispatch shim is fake.
export async function enableRoom(mf: Miniflare, env: AppEnv) {
	const output = await build({
		root: fileURLToPath(new URL("../..", import.meta.url)),
		configFile: false,
		envDir: false,
		logLevel: "error",
		build: {
			write: false,
			lib: { entry: "src/server/workspace-room.ts", formats: ["es"] },
			rolldownOptions: { external: ["cloudflare:workers"] },
		},
	});
	const built = Array.isArray(output) ? output[0] : output;
	if (!built || !("output" in built)) throw new Error("Expected bundled room");
	const chunk = built.output[0];
	await mf.setOptions({
		cf: false,
		modules: true,
		compatibilityDate: "2026-06-27",
		d1Databases: ["CORE_DB", "WORKSPACE_DB_001", "WORKSPACE_DB_002"],
		durableObjects: {
			WORKSPACE_ROOMS: { className: "WorkspaceRoom", useSQLite: true },
		},
		script: `${chunk.code}
			export default { fetch(request, env) {
				const name = new URL(request.url).hostname;
				return env.WORKSPACE_ROOMS.getByName(name).fetch(request);
			} }`,
	});
	for (const name of [
		"CORE_DB",
		"WORKSPACE_DB_001",
		"WORKSPACE_DB_002",
	] as const)
		env[name] = await mf.getD1Database(name);
	env.WORKSPACE_ROOMS = {
		getByName: (name: string) => ({
			fetch: (url: string, init: Parameters<Miniflare["dispatchFetch"]>[1]) =>
				mf.dispatchFetch(
					url.replace("https://room/", `https://${name}/`),
					init,
				),
		}),
	} as unknown as AppEnv["WORKSPACE_ROOMS"];
}
