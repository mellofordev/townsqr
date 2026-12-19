import { defineConfig } from "drizzle-kit";

export default defineConfig({
	dialect: "sqlite",
	schema: "./src/db/schema/workspace.ts",
	out: "./drizzle/d1/workspace",
});
