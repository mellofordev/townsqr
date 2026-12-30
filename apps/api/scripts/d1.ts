import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { isDeepStrictEqual } from "node:util";
import { experimental_readRawConfig, unstable_readConfig } from "wrangler";
import { z } from "zod";

const apiRoot = fileURLToPath(new URL("..", import.meta.url));
const localConfig = resolve(apiRoot, "wrangler.jsonc");
const remoteConfig = resolve(apiRoot, "wrangler.generated.json");
const webApp = resolve(apiRoot, "../web");
const [command, mode] = z
	.union([
		z.tuple([z.literal("migrate"), z.enum(["--local", "--remote"])]),
		z.tuple([z.literal("deploy"), z.literal("--remote")]),
	])
	.parse(process.argv.slice(2));

const accountId = z.string().regex(/^[a-f0-9]{32}$/i);
const databaseId = z
	.uuid()
	.toLowerCase()
	.refine(
		(id) => !id.startsWith("00000000-0000-"),
		"Use the UUID returned by Cloudflare.",
	);

function migrate(config: string) {
	execFileSync(
		"wrangler",
		[
			"d1",
			"migrations",
			"apply",
			"CORE_DB",
			mode,
			"--config",
			config,
			...(mode === "--local" ? ["--force"] : []),
		],
		{ stdio: "inherit" },
	);
}

// Workers AI and Vectorize have no local simulation, so only deployed
// Workers get semantic indexing. Local development uses keyword search.
function writeConfig() {
	const { rawConfig } = experimental_readRawConfig({ config: localConfig });
	const output = {
		...rawConfig,
		account_id: accountId.parse(process.env.CLOUDFLARE_ACCOUNT_ID),
		routes: ["app.townsqr.work", "townsqr.boywithacap.com"].map((pattern) => ({
			pattern,
			custom_domain: true,
		})),
		workers_dev: false,
		d1_databases: [
			{
				binding: "CORE_DB",
				database_id: databaseId.parse(process.env.TOWNSQR_CORE_DATABASE_ID),
				database_name: "townsqr-core",
				migrations_dir: "drizzle/core",
			},
		],
		ai: { binding: "AI" },
		vectorize: [
			{ binding: "KNOWLEDGE_INDEX", index_name: "townsqr-knowledge" },
		],
	};
	writeFileSync(remoteConfig, `${JSON.stringify(output, null, 2)}\n`);
	return output;
}

function databaseTargets(
	databases: {
		binding: string;
		database_id?: string;
		database_name?: string;
	}[],
) {
	return databases.map(({ binding, database_id, database_name }) => ({
		binding,
		database_id,
		database_name,
	}));
}

function deploy(expected: ReturnType<typeof writeConfig>) {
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
		!isDeepStrictEqual(
			databaseTargets(built.d1_databases),
			databaseTargets(expected.d1_databases),
		)
	)
		throw new Error(
			"Worker build has unexpected D1 bindings. Deployment stopped.",
		);
	execFileSync("wrangler", ["deploy", "--config", build], { stdio: "inherit" });
}

if (mode === "--local") {
	migrate(localConfig);
} else {
	const expected = writeConfig();
	migrate(remoteConfig);
	if (command === "deploy") deploy(expected);
}
