import { spawn, spawnSync } from "node:child_process";
import { constants } from "node:fs";
import { access } from "node:fs/promises";
import { homedir } from "node:os";
import { delimiter, join } from "node:path";

const maxLine = 32 * 1024 * 1024;

// Shown to the owner. The caller only learns that there was no answer.
export class AgentProblem extends Error {}

// Apps opened from the Dock do not get the terminal's PATH.
function folders() {
	return [
		join(homedir(), ".local/bin"),
		join(homedir(), ".bun/bin"),
		"/opt/homebrew/bin",
		"/usr/local/bin",
		...(process.env.PATH ?? "").split(delimiter),
		"/usr/bin",
		"/bin",
		"/usr/sbin",
		"/sbin",
	].filter(Boolean);
}

export async function findCommand(name: string, product: string) {
	for (const folder of folders()) {
		const path = join(folder, name);
		const found = await access(path, constants.X_OK).then(
			() => true,
			() => false,
		);
		if (found) return path;
	}
	throw new AgentProblem(`${product} isn’t installed on this computer.`);
}

const passedOn = [
	"HOME",
	"USER",
	"LOGNAME",
	"LANG",
	"TMPDIR",
	"SHELL",
	"CLAUDE_CONFIG_DIR",
	"CODEX_HOME",
	"HTTPS_PROXY",
	"HTTP_PROXY",
	"NO_PROXY",
	"NODE_EXTRA_CA_CERTS",
	"SSH_AUTH_SOCK",
];

type Command = {
	path: string;
	args: string[];
	cwd: string;
	signal: AbortSignal;
	env?: Record<string, string>;
	// The first input, then whatever each line of output calls for.
	input?: string;
	keepOpen?: boolean;
	onLine?: (line: string, send: (input: string | null) => void) => void;
};

// Agents start each command in a process group of its own, and a command whose
// parent is gone can no longer be traced. So find them all first. This blocks
// for a moment, which also lets it finish while the app is quitting.
export function killFamily(root: number) {
	const children = new Map<number, number[]>();
	const { stdout } = spawnSync("ps", ["-axo", "pid=,ppid="], {
		encoding: "utf8",
		timeout: 2000,
	});
	for (const line of (stdout ?? "").split("\n")) {
		const [pid, parent] = line.trim().split(/\s+/).map(Number);
		if (pid && parent)
			children.set(parent, [...(children.get(parent) ?? []), pid]);
	}
	const family = [root];
	for (const pid of family) family.push(...(children.get(pid) ?? []));
	for (const pid of [-root, ...family])
		try {
			process.kill(pid, "SIGKILL");
		} catch {}
}

export function execute(command: Command) {
	const { path, args, cwd, signal, env, input, keepOpen, onLine } = command;
	return new Promise<string>((resolve, reject) => {
		if (signal.aborted) return reject(signal.reason);
		const child = spawn(path, args, {
			cwd,
			detached: true,
			stdio: ["pipe", "pipe", "pipe"],
			env: {
				...Object.fromEntries(
					passedOn.flatMap((name) => {
						const value = process.env[name];
						return value ? [[name, value]] : [];
					}),
				),
				PATH: [...new Set(folders())].join(delimiter),
				...env,
			},
		});
		const kill = () => {
			if (child.pid) killFamily(child.pid);
		};
		const stop = (error: unknown) => {
			kill();
			reject(error);
		};
		const aborted = () => stop(signal.reason);
		signal.addEventListener("abort", aborted, { once: true });
		const send = (text: string | null) => {
			if (text === null) child.stdin.end();
			else child.stdin.write(text);
		};
		let all = "";
		let rest = "";
		child.stdout.setEncoding("utf8");
		child.stdout.on("data", (chunk: string) => {
			if (!onLine) {
				all += chunk;
				return;
			}
			rest += chunk;
			if (rest.length > maxLine) return stop(new Error("Too much output."));
			const lines = rest.split("\n");
			rest = lines.pop() ?? "";
			try {
				for (const line of lines) onLine(line, send);
			} catch (error) {
				stop(error);
			}
		});
		child.once("error", reject);
		let errors = "";
		child.stderr.setEncoding("utf8");
		child.stderr.on("data", (chunk: string) => {
			errors = (errors + chunk).slice(-4000);
		});
		child.once("close", (code) => {
			if (code) console.warn(`${path} exited with ${code}`, errors);
			signal.removeEventListener("abort", aborted);
			resolve(all);
		});
		child.stdin.on("error", () => {});
		if (input !== undefined) send(input);
		if (!keepOpen) send(null);
	});
}

export function parse(text: string): Record<string, unknown> | null {
	try {
		const value: unknown = JSON.parse(text);
		return typeof value === "object" && value !== null
			? (value as Record<string, unknown>)
			: null;
	} catch {
		return null;
	}
}
