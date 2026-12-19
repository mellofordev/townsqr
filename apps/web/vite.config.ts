import { cloudflare } from "@cloudflare/vite-plugin";
import tailwindcss from "@tailwindcss/vite";
import { tanstackRouter } from "@tanstack/router-plugin/vite";
import viteReact from "@vitejs/plugin-react";
import { defineConfig } from "vite";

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
	],
});
