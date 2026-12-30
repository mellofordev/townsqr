import { fileURLToPath } from "node:url";
import sitemap from "@astrojs/sitemap";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "astro/config";

const stub = (name: string) =>
	fileURLToPath(new URL(`./src/app/stubs/${name}.ts`, import.meta.url));

// The page renders the real app at build time. These modules need a browser or
// a server, so the build swaps them for ones that return sample data.
export default defineConfig({
	site: "https://townsqr.work",
	integrations: [sitemap()],
	vite: {
		plugins: [tailwindcss()],
		define: {
			"import.meta.env.VITE_ENABLE_ONTOLOGY": JSON.stringify("true"),
			"window.matchMedia": "undefined",
		},
		resolve: {
			dedupe: [
				"react",
				"react-dom",
				"@tanstack/react-query",
				"@tanstack/react-router",
			],
			alias: {
				"#/lib/api.ts": stub("api"),
				"#/lib/auth-client.ts": stub("auth-client"),
				"#/store/clock.ts": stub("clock"),
				"#/store/theme.ts": stub("theme"),
			},
		},
		ssr: { noExternal: process.argv.includes("build") ? true : undefined },
	},
});
