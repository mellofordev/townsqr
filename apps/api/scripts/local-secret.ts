import { randomBytes } from "node:crypto";
import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseEnv } from "node:util";

const apiRoot = fileURLToPath(new URL("..", import.meta.url));
const pathOf = (name: string) => resolve(apiRoot, name);

function read(name: string) {
	return existsSync(pathOf(name)) ? readFileSync(pathOf(name), "utf8") : "";
}

// Wrangler ignores the dotenv files when .dev.vars exists.
const devVars = existsSync(pathOf(".dev.vars"));
const target = devVars ? ".dev.vars" : ".env.local";
const sources = devVars ? [target] : [".env", target];
const { BETTER_AUTH_SECRET: secret } = parseEnv(sources.map(read).join("\n"));

if (!secret?.trim()) {
	const separator = /[^\n]$/.test(read(target)) ? "\n" : "";
	appendFileSync(
		pathOf(target),
		`${separator}BETTER_AUTH_SECRET=${randomBytes(32).toString("base64")}\n`,
		{ mode: 0o600 },
	);
	console.info(`Added a local BETTER_AUTH_SECRET to apps/api/${target}`);
}
