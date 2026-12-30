import { defineConfig } from "vitest/config";
import { reactCompiler } from "./apps/web/react-compiler.config.ts";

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
					exclude: ["tests/integration/**"],
				},
			},
			{
				extends: true,
				test: {
					name: "integration",
					root: "apps/api",
					include: ["tests/integration/**/*.test.ts"],
					setupFiles: ["./tests/integration/fixtures.ts"],
				},
			},
			{
				extends: true,
				test: {
					name: "desktop",
					root: "apps/desktop",
					include: ["tests/**/*.test.ts"],
				},
			},
			{
				extends: true,
				plugins: [reactCompiler()],
				test: {
					name: "web",
					root: "apps/web",
					include: ["tests/**/*.test.{ts,tsx}"],
				},
			},
		],
	},
});
