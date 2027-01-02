import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { AgentProblem, execute, findCommand, parse } from "./process.ts";
import type { Provider, Session } from "./run.ts";
import { claudeSteps } from "./steps.ts";
import { serverName } from "./tool-server.ts";

const spoken = [
	"--print",
	"--input-format",
	"stream-json",
	"--output-format",
	"stream-json",
	"--verbose",
	"--allowedTools",
	`mcp__${serverName}`,
];

// None of Claude Code's own tools but web search, and no settings, hooks,
// memory, saved sessions or other MCP servers. An unknown option makes Claude
// Code exit, so an old version cannot run with less.
const answersOnly = [
	"--tools",
	"WebSearch",
	"--strict-mcp-config",
	"--setting-sources",
	"",
	"--restricted",
	"--disable-slash-commands",
	"--no-session-persistence",
	"--no-chrome",
	"--permission-mode",
	"dontAsk",
];

// The owner's own Claude Code, with their settings, skills and servers. Auto
// mode approves ordinary work and blocks what looks destructive or planted.
const work = {
	auto: ["--permission-mode", "auto"],
	full: ["--dangerously-skip-permissions"],
};

type Waiting = {
	resolve: (answer: string) => void;
	reject: (error: unknown) => void;
};

const say = (content: string) =>
	`${JSON.stringify({ type: "user", message: { role: "user", content } })}\n`;

// True only when Claude Code reports nothing beyond what it was given.
function isLocked(event: Record<string, unknown>, tools: readonly string[]) {
	const { tools: reported, mcp_servers: servers } = event;
	const expected = [
		"WebSearch",
		...tools.map((name) => `mcp__${serverName}__${name}`),
	];
	return (
		Array.isArray(reported) &&
		reported.every((tool) => expected.includes(tool)) &&
		Array.isArray(servers) &&
		servers.every((server) => server?.name === serverName)
	);
}

export const claudeCode: Provider = {
	async open(options) {
		const { folder, temporary, signal, run, tools, system } = options;
		const { resume, access, onSteps } = options;
		const path = await findCommand("claude", "Claude Code");
		const account = parse(
			await execute({
				path,
				args: ["auth", "status", "--json"],
				cwd: temporary,
				signal,
			}),
		);
		if (!account?.loggedIn)
			throw new AgentProblem("Sign in to Claude Code on this computer first.");
		const config = join(temporary, "tools.json");
		await writeFile(
			config,
			JSON.stringify({
				mcpServers: {
					[serverName]: {
						type: "http",
						url: tools.url,
						headers: { Authorization: `Bearer ${tools.token}` },
					},
				},
			}),
			{ mode: 0o600 },
		);

		let waiting: Waiting | undefined;
		let locked = false;
		let send: ((input: string | null) => void) | undefined;
		let queued: string | null | undefined;
		let id: string | undefined;
		const write = (input: string | null) => {
			if (send) send(input);
			else queued = input;
		};
		const fail = (error: unknown) => {
			waiting?.reject(error);
			waiting = undefined;
		};
		function start(first: string) {
			const ended = execute({
				path,
				args: [
					...spoken,
					...(run.trusted
						? [...work[access], "--disallowedTools", "AskUserQuestion"]
						: answersOnly),
					"--mcp-config",
					config,
					run.trusted ? "--append-system-prompt" : "--system-prompt",
					system,
					...(run.trusted && resume ? ["--resume", resume] : []),
				],
				cwd: folder,
				signal,
				input: say(first),
				keepOpen: true,
				onLine(line, sender) {
					send = sender;
					if (queued !== undefined) {
						sender(queued);
						queued = undefined;
					}
					const event = parse(line);
					if (typeof event?.session_id === "string") id = event.session_id;
					if (event?.type === "system" && event.subtype === "init") {
						if (!run.trusted && !isLocked(event, tools.names))
							throw new AgentProblem(
								"Claude Code started with other tools turned on, so TownSqr stopped it.",
							);
						locked = true;
					}
					if (event) onSteps(claudeSteps(event));
					if (event?.type !== "result") return;
					const answered =
						locked &&
						event.is_error === false &&
						typeof event.result === "string" &&
						event.result.trim();
					if (answered) waiting?.resolve(answered);
					else fail(new AgentProblem(unanswered));
					waiting = undefined;
				},
			});
			ended.then(() => fail(new AgentProblem(unanswered)), fail);
		}
		let started = false;
		const session: Session = {
			secret: typeof account.email === "string" ? account.email : undefined,
			ask(text) {
				return new Promise((resolve, reject) => {
					waiting = { resolve, reject };
					if (started) return write(say(text));
					started = true;
					start(text);
				});
			},
			id: () => id,
			close: () => write(null),
		};
		return session;
	},
};

const unanswered =
	"Claude Code didn’t return an answer. Check that it is up to date and within its usage limit.";
