import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { expect, test, vi } from "vitest";

// Exercise the runner and its actual registry SQL without credentials or a live account.
const commands = vi.hoisted(() =>
	vi.fn<(file: string, args: string[]) => string>(),
);
const writeConfig = vi.hoisted(() =>
	vi.fn<(file: string, data: string) => void>(),
);
vi.mock("node:child_process", () => ({ execFileSync: commands }));
vi.mock("node:fs", async (importOriginal) => ({
	...(await importOriginal<typeof import("node:fs")>()),
	writeFileSync: writeConfig,
}));
vi.mock("wrangler", () => ({
	experimental_readRawConfig: () => ({ rawConfig: { name: "test" } }),
	unstable_readConfig: () => JSON.parse(writeConfig.mock.lastCall?.[1] ?? "{}"),
}));

test("preview, failed deployment and retry use a single remote database", async () => {
	const db = new DatabaseSync(":memory:");
	const id = crypto.randomUUID();
	const core = crypto.randomUUID();
	const api = vi.fn(async () =>
		Response.json({
			success: true,
			result: {
				name: `townsqr-${core.slice(0, 8)}-workspace-db-001`,
				uuid: id,
			},
		}),
	);
	const originalArgs = process.argv;
	const steps: string[] = [];
	let failDeploy = true;
	const run = async (...args: string[]) => {
		vi.resetModules();
		process.argv = ["node", "scripts/d1.ts", "scale", "--remote", ...args];
		await import("../scripts/d1.ts");
	};
	try {
		const coreSql = readFileSync(
			new URL("../drizzle/d1/core/0000_core.sql", import.meta.url),
			"utf8",
		);
		for (const sql of coreSql.split("--> statement-breakpoint"))
			if (sql.includes("`workspace_database`")) db.exec(sql);
		db.exec("CREATE TABLE organization (database_binding TEXT UNIQUE)");
		vi.stubEnv("CLOUDFLARE_ACCOUNT_ID", "a".repeat(32));
		vi.stubEnv("TOWNSQR_CORE_DATABASE_ID", core);
		vi.stubEnv("CLOUDFLARE_API_TOKEN", "fake");
		vi.stubEnv("TOWNSQR_D1_MAX", "1");
		vi.stubEnv("TOWNSQR_D1_SPARES", "1");
		vi.stubGlobal("fetch", api);
		vi.spyOn(console, "info").mockImplementation(() => {});
		commands.mockImplementation((file, args) => {
			if (file === "wrangler" && args[1] === "execute") {
				const sql = args[args.indexOf("--command") + 1];
				expect.assert(sql);
				const results = db.prepare(sql).all();
				return JSON.stringify([{ success: true, results }]);
			}
			if (file === "wrangler" && args[1] === "migrations")
				steps.push(`migrate ${args[3]}`);
			else if (file === "bun" && args[1] === "build") steps.push("build");
			else if (file === "wrangler" && args[0] === "deploy") {
				steps.push("deploy");
				if (failDeploy) throw new Error("Deployment interrupted");
			} else throw new Error("Unexpected runner command");
			return "";
		});
		await run();
		expect(api).not.toHaveBeenCalled();
		expect(steps).toEqual([]);

		const rows = db.prepare("SELECT * FROM workspace_database");
		await expect(run("--apply")).rejects.toThrow("Deployment interrupted");
		expect(rows.all()).toEqual([
			{ binding: "WORKSPACE_DB_001", database_id: id, deployed: 0 },
		]);
		expect(steps).toEqual(["migrate WORKSPACE_DB_001", "build", "deploy"]);

		failDeploy = false;
		steps.length = 0;
		await run("--apply");
		expect(steps).toEqual(["migrate WORKSPACE_DB_001", "build", "deploy"]);
		expect(rows.all()).toMatchObject([{ database_id: id, deployed: 1 }]);
		expect(
			JSON.parse(writeConfig.mock.lastCall?.[1] ?? "{}").d1_databases,
		).toMatchObject([
			{ binding: "CORE_DB", database_id: core },
			{ binding: "WORKSPACE_DB_001", database_id: id },
		]);

		steps.length = 0;
		await run("--apply");
		expect(api).toHaveBeenCalledTimes(1);
		expect(steps).toEqual([]);
	} finally {
		process.argv = originalArgs;
		db.close();
		vi.unstubAllEnvs();
		vi.unstubAllGlobals();
		vi.restoreAllMocks();
	}
});
