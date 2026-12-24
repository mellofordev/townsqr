import { fileURLToPath } from "node:url";
import type { Miniflare } from "miniflare";
import type { AppEnv } from "#/core/env.ts";
import { miniflareWorkspaces } from "./workspaces.ts";

// Host the workspace object in workerd so WebSocketPair, hibernation, alarms
// and attachments behave as deployed. Only the RPC transport is a test shim.
export async function hostWorkspaces(mf: Miniflare, env: AppEnv) {
	const { build } = await import("vite");
	const output = await build({
		root: fileURLToPath(new URL("../..", import.meta.url)),
		configFile: false,
		envDir: false,
		logLevel: "error",
		build: {
			write: false,
			lib: { entry: "tests/integration/workspace-worker.ts", formats: ["es"] },
			rolldownOptions: { external: ["cloudflare:workers"] },
		},
	});
	const built = Array.isArray(output) ? output[0] : output;
	if (!built || !("output" in built))
		throw new Error("Expected bundled workspace");
	const chunk = built.output[0];
	await mf.setOptions({
		cf: false,
		modules: true,
		compatibilityDate: "2026-06-27",
		compatibilityFlags: ["nodejs_compat"],
		d1Databases: ["CORE_DB"],
		r2Buckets: ["ATTACHMENTS"],
		durableObjects: {
			WORKSPACES: { className: "TestWorkspace", useSQLite: true },
		},
		script: chunk.code,
	});
	env.CORE_DB = await mf.getD1Database("CORE_DB");
	env.ATTACHMENTS = (await mf.getR2Bucket(
		"ATTACHMENTS",
	)) as unknown as AppEnv["ATTACHMENTS"];
	return miniflareWorkspaces(mf);
}
