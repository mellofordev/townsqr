import { defineConfig } from "vitest/config";

export default defineConfig({
	resolve: { tsconfigPaths: true },
	envDir: false,
	test: {
		testTimeout: 30000,
		hookTimeout: 30000,
		projects: [
			{
				extends: true,
				test: {
					name: "app",
					include: ["tests/**/*.test.{ts,tsx}"],
					exclude: ["tests/d1/**"],
				},
			},
			{
				extends: true,
				test: {
					name: "d1",
					include: ["tests/d1/**/*.test.ts"],
					setupFiles: ["./tests/d1/fixtures.ts"],
				},
			},
		],
	},
});
