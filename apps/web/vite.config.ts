import { resolve } from "node:path";
import { cloudflare } from "@cloudflare/vite-plugin";
import tailwindcss from "@tailwindcss/vite";
import { tanstackRouter } from "@tanstack/router-plugin/vite";
import viteReact from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";

// Migrations live outside the web root, so Vite would not see a new file. Once
// it does, the worker reloads and each workspace object migrates on its next
// request, without restarting the server and reloading every open tab.
function watchWorkspaceMigrations(): Plugin {
	return {
		name: "townsqr:workspace-migrations",
		apply: "serve",
		configureServer(server) {
			server.watcher.add(
				resolve(import.meta.dirname, "../api/drizzle/workspace"),
			);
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
		watchWorkspaceMigrations(),
	],
});
