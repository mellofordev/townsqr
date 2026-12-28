import { readdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { cloudflare } from "@cloudflare/vite-plugin";
import tailwindcss from "@tailwindcss/vite";
import { tanstackRouter } from "@tanstack/router-plugin/vite";
import viteReact from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";
import { reactCompiler } from "./react-compiler.config.ts";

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

const emojiCategories = [
	"Smileys & Emotion",
	"People & Body",
	"Animals & Nature",
	"Food & Drink",
	"Travel & Places",
	"Activities",
	"Objects",
	"Symbols",
	"Flags",
];

type EmojiSource = {
	name: string;
	image: string;
	short_names: string[];
	category: string;
	sort_order: number;
	has_img_apple: boolean;
	obsoleted_by?: string;
};

// Emoji images are served from the package at /emoji/<id>.png, with a compact
// index at /emoji/data.json: [id, label, keywords, category index] per emoji.
function emojiAssets(): Plugin {
	const root = dirname(
		createRequire(import.meta.url).resolve(
			"emoji-datasource-apple/package.json",
		),
	);
	const images = resolve(root, "img/apple/64");
	const index = () => {
		const source: EmojiSource[] = JSON.parse(
			readFileSync(resolve(root, "emoji.json"), "utf8"),
		);
		const rows = source
			.filter(
				(item) =>
					item.has_img_apple &&
					!item.obsoleted_by &&
					emojiCategories.includes(item.category),
			)
			.sort((a, b) => a.sort_order - b.sort_order)
			.map((item) => [
				item.image.replace(/\.png$/, ""),
				item.name.toLowerCase(),
				item.short_names.join(" ").replaceAll("_", " "),
				emojiCategories.indexOf(item.category),
			]);
		return JSON.stringify({ categories: emojiCategories, emoji: rows });
	};
	const served = /^\/emoji\/([0-9a-f-]+\.png|data\.json)$/;
	return {
		name: "townsqr:emoji",
		configureServer(server) {
			server.middlewares.use((request, response, next) => {
				const file = request.url?.split("?")[0]?.match(served)?.[1];
				if (!file) return next();
				if (file === "data.json") {
					response.setHeader("content-type", "application/json");
					return response.end(index());
				}
				try {
					const body = readFileSync(resolve(images, file));
					response.setHeader("content-type", "image/png");
					response.setHeader("cache-control", "max-age=31536000, immutable");
					response.end(body);
				} catch {
					next();
				}
			});
		},
		generateBundle() {
			if (this.environment.name !== "client") return;
			const data = JSON.parse(index()) as { emoji: string[][] };
			const wanted = new Set(data.emoji.map(([id]) => `${id}.png`));
			for (const file of readdirSync(images))
				if (wanted.has(file))
					this.emitFile({
						type: "asset",
						fileName: `emoji/${file}`,
						source: readFileSync(resolve(images, file)),
					});
			this.emitFile({
				type: "asset",
				fileName: "emoji/data.json",
				source: index(),
			});
		},
	};
}

// The SPA is served as static assets by the API Worker, so the web app and
// /api share one origin in development and production.
export default defineConfig({
	plugins: [
		tanstackRouter({ target: "react", autoCodeSplitting: true }),
		viteReact(),
		reactCompiler(),
		tailwindcss(),
		cloudflare({
			configPath:
				process.env.CLOUDFLARE_VITE_WRANGLER_CONFIG_PATH ??
				"../api/wrangler.jsonc",
			persistState: { path: "../api/.wrangler/state" },
		}),
		watchWorkspaceMigrations(),
		emojiAssets(),
	],
});
