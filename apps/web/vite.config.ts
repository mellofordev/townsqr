import { resolve } from "node:path";
import { cloudflare } from "@cloudflare/vite-plugin";
import tailwindcss from "@tailwindcss/vite";
import { tanstackRouter } from "@tanstack/router-plugin/vite";
import viteReact from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";

// Each workspace object migrates its own database when it starts. A running
// object never starts again in development, so restart the runtime instead.
function restartOnWorkspaceMigration(): Plugin {
	const folder = resolve(import.meta.dirname, "../api/drizzle/workspace");
	return {
		name: "townsqr:workspace-migrations",
		apply: "serve",
		configureServer(server) {
			server.watcher.add(folder);
			const restart = (file: string) => {
				if (file.startsWith(folder) && file.endsWith(".sql"))
					void server.restart();
			};
			server.watcher.on("add", restart);
			server.watcher.on("change", restart);
		},
	};
}

// The SPA is served as static assets by the API Worker, so the web app and
// /api share one origin in development and production.
export default defineConfig({
	plugins: [
		tanstackRouter({ target: "react", autoCodeSplitting: true }),
		viteReact(),
		tailwindcss(),
		cloudflare({
			configPath:
				process.env.CLOUDFLARE_VITE_WRANGLER_CONFIG_PATH ??
				"../api/wrangler.jsonc",
			persistState: { path: "../api/.wrangler/state" },
		}),
		restartOnWorkspaceMigration(),
	],
});
