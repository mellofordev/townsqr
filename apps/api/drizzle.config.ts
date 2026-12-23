import { defineConfig } from "drizzle-kit";

export default defineConfig({
	dialect: "sqlite",
	schema: "./src/db/schema/core.ts",
	out: "./drizzle/d1/core",
});
