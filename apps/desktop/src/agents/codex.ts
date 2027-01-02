import { AgentProblem, execute, findCommand, parse } from "./process.ts";
import type { Provider } from "./run.ts";
import { codexSteps } from "./steps.ts";
import { serverName } from "./tool-server.ts";

const tokenName = "TOWNSQR_TOOLS_TOKEN";

// Every way Codex has to touch this computer, its apps or its accounts. An
// unknown name makes Codex exit, so a changed version cannot run with less.
const switchedOff = [
	"shell_tool",
	"unified_exec",
	"shell_snapshot",
	"view_image",
	"apps",
	"browser_use",
	"browser_use_external",
	"browser_use_full_cdp_access",
	"in_app_browser",
	"in_app_chat",
	"computer_use",
	"plugins",
	"remote_plugin",
	"hooks",
	"multi_agent",
	"image_generation",
	"skill_mcp_dependency_install",
	"tool_suggest",
	"goals",
	"external_agent_memory_import",
	"workspace_dependencies",
	"worktrees",
	"sleep_tool",
];

const answersOnly = [
	"--ignore-user-config",
	"--ignore-rules",
	"--strict-config",
	...switchedOff.flatMap((name) => ["--disable", name]),
	"--config",
	'approval_policy="never"',
	"--config",
	'sandbox_mode="read-only"',
	"--web-search",
	"live",
];

// The owner's own Codex. Its workspace sandbox stays on, and Codex reviews
// anything that needs to leave it.
const work = {
	auto: {
		start: ["--approve-for-me"],
		resume: ["--approvals-reviewer", "auto-review"],
	},
	full: {
		start: ["--dangerously-bypass-approvals-and-sandbox"],
		resume: ["--dangerously-bypass-approvals-and-sandbox"],
	},
};

// What an answer-only run may do. Anything else ends it unposted.
const harmless = new Set([
	"agent_message",
	"reasoning",
	"web_search",
	"tool_call",
	"error",
	"todo_list",
]);

const unanswered =
	"Codex didn’t return an answer. Check that it is up to date and within its usage limit.";

export const codex: Provider = {
	async open({ folder, signal, run, tools, system, resume, access, onSteps }) {
		const path = await findCommand("codex", "Codex");
		const server = `mcp_servers.${serverName}`;
		const connection = [
			"--config",
			`${server}.url=${JSON.stringify(tools.url)}`,
			"--config",
			`${server}.bearer_token_env_var=${JSON.stringify(tokenName)}`,
			"--config",
			`${server}.default_tools_approval_mode="approve"`,
		];
		let id = run.trusted ? resume : undefined;
		let first = true;

		async function turn(text: string) {
			let answer = "";
			let problem = "";
			const args = [
				"exec",
				...(id ? ["resume"] : ["--cd", folder]),
				"--json",
				"--skip-git-repo-check",
				...(run.trusted ? work[access][id ? "resume" : "start"] : answersOnly),
				...connection,
				...(id ? [id] : []),
				"-",
			];
			await execute({
				path,
				args,
				cwd: folder,
				signal,
				env: { [tokenName]: tools.token },
				input: first ? `${system}\n\n${text}` : text,
				onLine(line) {
					const event = parse(line);
					if (
						event?.type === "thread.started" &&
						typeof event.thread_id === "string"
					)
						id = event.thread_id;
					const item = event?.item as Record<string, unknown> | undefined;
					if (item && !run.trusted) {
						const ours =
							item.type === "mcp_tool_call" &&
							(item.server === serverName || item.server === "codex");
						if (!ours && !harmless.has(String(item.type)))
							throw new AgentProblem(
								"Codex tried to do more than answer, so TownSqr stopped it.",
							);
					}
					if (event) onSteps(codexSteps(event));
					if (
						event?.type === "item.completed" &&
						item?.type === "agent_message" &&
						typeof item.text === "string" &&
						item.phase !== "commentary"
					)
						answer = item.text;
					if (event?.type === "turn.failed") {
						const error = event.error as { message?: unknown } | undefined;
						problem = String(error?.message ?? "");
					}
				},
			});
			first = false;
			if (!answer.trim())
				throw new AgentProblem(
					problem ? `Codex stopped: ${problem.slice(0, 200)}` : unanswered,
				);
			return answer.trim();
		}
		return { ask: turn, id: () => id, close() {} };
	},
};
