import { defineConfig } from "vitest/config";

export default defineConfig({
	resolve: { tsconfigPaths: true },
	envDir: false,
	test: { testTimeout: 30000, hookTimeout: 30000 },
});
