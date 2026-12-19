import { defineConfig } from "vitest/config";

export default defineConfig({
	envDir: false,
	test: {
		testTimeout: 30000,
		hookTimeout: 30000,
		projects: [
			{
				extends: true,
				test: {
					name: "client",
					root: "packages/client",
					include: ["tests/**/*.test.ts"],
				},
			},
			{
				extends: true,
				test: {
					name: "api",
					root: "apps/api",
					include: ["tests/**/*.test.ts"],
					exclude: ["tests/d1/**"],
				},
			},
			{
				extends: true,
				test: {
					name: "d1",
					root: "apps/api",
					include: ["tests/d1/**/*.test.ts"],
					setupFiles: ["./tests/d1/fixtures.ts"],
				},
			},
			{
				extends: true,
				test: {
					name: "web",
					root: "apps/web",
					include: ["tests/**/*.test.{ts,tsx}"],
				},
			},
		],
	},
});
