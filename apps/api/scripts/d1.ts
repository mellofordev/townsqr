import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { isDeepStrictEqual } from "node:util";
import { experimental_readRawConfig, unstable_readConfig } from "wrangler";
import { z } from "zod";
import {
	type AccountId,
	accountId as accountIdSchema,
	binding,
	checkInventory,
	createWorkspaceDatabase,
	type DatabaseId,
	databaseId,
	limits,
	planCapacity,
	type Registration,
	registration,
} from "./workspace-capacity.ts";

const apiRoot = fileURLToPath(new URL("..", import.meta.url));
const localConfig = resolve(apiRoot, "wrangler.jsonc");
const remoteConfig = resolve(apiRoot, "wrangler.generated.json");
const webApp = resolve(apiRoot, "../web");
const [command, mode, apply, watch] = z
	.union([
		z.tuple([z.enum(["migrate", "capacity"]), z.literal("--local")]),
		z.tuple([z.enum(["migrate", "deploy", "scale"]), z.literal("--remote")]),
		z.tuple([
			z.literal("scale"),
			z.literal("--remote"),
			z.literal("--apply"),
			z.literal("--watch").optional(),
		]),
	])
	.parse(process.argv.slice(2));
const local = mode === "--local";
const config = local ? localConfig : remoteConfig;

function execute(sql: string) {
	const stdout = execFileSync(
		"wrangler",
		[
			"d1",
			"execute",
			"CORE_DB",
			mode,
			"--config",
			config,
			"--json",
			"--command",
			sql,
		],
		{ encoding: "utf8", maxBuffer: 4 * 1024 * 1024 },
	);
	const [result] = z
		.tuple([
			z.object({ success: z.literal(true), results: z.array(z.unknown()) }),
		])
		.parse(JSON.parse(stdout));
	return result.results;
}

function migrate(name: string) {
	execFileSync(
		"wrangler",
		["d1", "migrations", "apply", name, mode, "--config", config],
		{ stdio: "inherit" },
	);
}

function assignedBindings() {
	return z
		.array(z.object({ binding }))
		.parse(execute("SELECT database_binding AS binding FROM organization"))
		.map((row) => row.binding);
}

function runLocal() {
	const databases = z
		.array(
			z.object({
				binding: z.union([z.literal("CORE_DB"), binding]),
				remote: z.literal(false).optional(),
				database_id: z.string().optional(),
				preview_database_id: z.string().optional(),
				migrations_dir: z.string(),
			}),
		)
		.parse(unstable_readConfig({ config: localConfig }).d1_databases);
	const names = new Set(databases.map((db) => db.binding));
	if (
		!names.has("CORE_DB") ||
		names.size < 2 ||
		names.size !== databases.length
	)
		throw new Error("Configure CORE_DB and unique workspace bindings.");
	const ids = new Set<string>();
	for (const db of databases) {
		const core = db.binding === "CORE_DB";
		const id = db.preview_database_id ?? db.database_id ?? db.binding;
		if (
			ids.has(id) ||
			db.migrations_dir !== (core ? "drizzle/d1/core" : "drizzle/d1/workspace")
		)
			throw new Error(`Invalid local D1 configuration for ${db.binding}`);
		ids.add(id);
	}
	if (command === "migrate") {
		for (const name of names) migrate(name);
		return;
	}
	const used = new Set(assignedBindings());
	for (const key of used)
		if (!names.has(key)) throw new Error(`Missing local binding ${key}.`);
	console.info({
		assigned: used.size,
		free: [...names].filter((key) => key !== "CORE_DB" && !used.has(key)),
	});
}

function writeConfig(
	accountId: AccountId,
	coreId: DatabaseId,
	databases: Registration[],
) {
	const { rawConfig } = experimental_readRawConfig({ config: localConfig });
	const d1_databases = [
		{
			binding: "CORE_DB",
			database_id: coreId,
			database_name: "townsqr-core",
			migrations_dir: "drizzle/d1/core",
		},
		...databases.map(({ binding, database_id }) => ({
			binding,
			database_id,
			migrations_dir: "drizzle/d1/workspace",
		})),
	];
	// Workers AI and Vectorize have no local simulation, so only deployed
	// Workers get semantic indexing. Local development uses keyword search.
	const output = {
		...rawConfig,
		account_id: accountId,
		d1_databases,
		ai: { binding: "AI" },
		vectorize: [
			{ binding: "KNOWLEDGE_INDEX", index_name: "townsqr-knowledge" },
		],
	};
	writeFileSync(remoteConfig, `${JSON.stringify(output, null, 2)}\n`);
	return output;
}

async function runRemote() {
	const accountId = accountIdSchema.parse(process.env.CLOUDFLARE_ACCOUNT_ID);
	const coreId = databaseId.parse(process.env.TOWNSQR_CORE_DATABASE_ID);
	writeConfig(accountId, coreId, []);
	if (command === "migrate") migrate("CORE_DB");
	const databases = z
		.array(registration)
		.parse(
			execute(
				"SELECT binding, database_id, deployed FROM workspace_database ORDER BY binding",
			),
		);
	const assigned = assignedBindings();
	checkInventory({ coreId, databases, assigned });

	if (command === "scale") {
		const settings = limits.parse({
			spares: process.env.TOWNSQR_D1_SPARES,
			maximum: process.env.TOWNSQR_D1_MAX,
		});
		const plan = planCapacity({ assigned, databases, ...settings });
		console.info(plan);
		if (!apply || (!plan.pending.length && !plan.additions.length)) {
			writeConfig(accountId, coreId, databases);
			return;
		}
		const token = process.env.CLOUDFLARE_API_TOKEN;
		if (!token)
			throw new Error("Set CLOUDFLARE_API_TOKEN on the deployment runner.");
		for (const name of plan.additions) {
			const row = await createWorkspaceDatabase({
				accountId,
				token,
				coreId,
				name,
			});
			// Wrangler's CLI accepts SQL text. Both interpolated values have strict, closed formats.
			try {
				execute(
					`INSERT INTO workspace_database (binding,database_id) VALUES ('${row.binding}','${row.database_id}')`,
				);
			} catch (cause) {
				throw new Error(
					`Created D1 ${row.database_id}. Check the registration for ${row.binding} before retrying.`,
					{ cause },
				);
			}
			databases.push(row);
		}
	}
	const expected = writeConfig(accountId, coreId, databases);
	for (const db of databases) {
		if (command === "migrate" || !db.deployed) migrate(db.binding);
	}
	if (command === "migrate") return;
	if (!databases.length)
		throw new Error(
			"Create the initial workspace databases with db:scale:remote --apply.",
		);
	deploy(expected, databases);
}

function deploy(
	expected: ReturnType<typeof writeConfig>,
	databases: Registration[],
) {
	const buildEnv: NodeJS.ProcessEnv = {
		...process.env,
		CLOUDFLARE_VITE_WRANGLER_CONFIG_PATH: remoteConfig,
	};
	delete buildEnv.CLOUDFLARE_API_TOKEN;
	execFileSync("bun", ["run", "build"], {
		cwd: webApp,
		stdio: "inherit",
		env: buildEnv,
	});
	const build = resolve(
		webApp,
		"dist",
		z.string().parse(expected.name),
		"wrangler.json",
	);
	const built = unstable_readConfig({ config: build });

	if (
		built.account_id !== expected.account_id ||
		!isDeepStrictEqual(built.d1_databases, expected.d1_databases)
	) {
		throw new Error(
			"Worker build has unexpected D1 bindings. Deployment stopped.",
		);
	}
	execFileSync("wrangler", ["deploy", "--config", build], { stdio: "inherit" });
	for (const db of databases) {
		if (!db.deployed)
			execute(
				`UPDATE workspace_database SET deployed = 1 WHERE binding = '${db.binding}' AND database_id = '${db.database_id}'`,
			);
	}
}

if (local) {
	runLocal();
} else {
	do {
		await runRemote();
		if (watch) await delay(5 * 60 * 1000);
	} while (watch);
}
