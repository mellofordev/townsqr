import { type ChildProcess, spawn, spawnSync } from "node:child_process";
import { resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const port = 3000;
const origin = `http://localhost:${port}`;
const running: ChildProcess[] = [];

function stop(code: number): never {
	for (const { pid, exitCode } of running)
		if (pid && exitCode === null)
			try {
				process.kill(-pid, "SIGTERM");
			} catch {}
	process.exit(code);
}

// Each script starts children of its own. A group per script lets one signal
// stop them all.
function start(...args: string[]) {
	const child = spawn("bun", ["run", ...args], {
		cwd: root,
		detached: true,
		stdio: ["ignore", "inherit", "inherit"],
	});
	child.once("exit", (code) => stop(code ?? 1));
	running.push(child);
}

function serverFolder() {
	const lsof = (...args: string[]) =>
		spawnSync("lsof", args, { encoding: "utf8" }).stdout ?? "";
	const pid = lsof("-tnP", `-iTCP:${port}`, "-sTCP:LISTEN").split("\n")[0];
	if (!pid) return undefined;
	return lsof("-a", "-p", pid, "-d", "cwd", "-Fn").match(/^n(.+)$/m)?.[1];
}

async function startServer() {
	start("dev");
	while (!(await fetch(origin).catch(() => undefined))?.ok)
		await new Promise((done) => setTimeout(done, 200));
}

for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"] as const)
	process.once(signal, () => stop(0));

if (!process.env.TOWNSQR_URL) {
	const folder = serverFolder();
	if (!folder) await startServer();
	else if (folder === resolve(root, "apps/web"))
		console.log(`Using the dev server already running on ${origin}`);
	else {
		console.error(
			`Port ${port} is in use by ${folder}.\nStop that server, then run this again.`,
		);
		stop(1);
	}
}

start("--cwd", "apps/desktop", "dev");
