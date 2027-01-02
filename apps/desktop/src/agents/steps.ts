import { homedir } from "node:os";
import type { RunStep } from "@townsqr/contract/sessions";
import { serverName } from "./tool-server.ts";

const maxText = 600;
type Fields = Record<string, unknown>;

const text = (value: unknown) => (typeof value === "string" ? value : "");

// Short names for places on this computer.
export function tidy(value: string, folder: string) {
	const short = value
		.replaceAll(`${folder}/`, "")
		.replaceAll(homedir(), "~")
		.trim();
	return short.length > maxText ? `${short.slice(0, maxText - 1)}…` : short;
}

const workspaceSteps: Record<string, (input: Fields) => string> = {
	search: (input) => `Searched for “${text(input.query)}”`,
	open_page: (input) => `Opened the page ${text(input.key)}`,
	read_thread: () => "Read a thread",
	read_channel: (input) =>
		`Read #${text(input.channel).replace(/^#/, "") || "channel"}`,
	ask_agent: (input) => `Asked ${text(input.name) || "another agent"}`,
	post_message: (input) =>
		`Posted in #${text(input.channel).replace(/^#/, "")}`,
	save_page: (input) => `Saved the page ${text(input.key)}`,
};

function workspaceStep(name: string, input: Fields): RunStep {
	return {
		kind: "workspace",
		text: workspaceSteps[name]?.(input) ?? "Used TownSqr",
	};
}

function claudeTool(name: string, input: Fields): RunStep | null {
	const ours = `mcp__${serverName}__`;
	if (name.startsWith(ours))
		return workspaceStep(name.slice(ours.length), input);
	const file = text(input.file_path) || text(input.notebook_path);
	switch (name) {
		case "Bash":
			return { kind: "command", text: text(input.command) };
		case "Edit":
		case "MultiEdit":
		case "Write":
		case "NotebookEdit":
			return { kind: "edit", text: file };
		case "Read":
			return { kind: "read", text: file };
		case "Grep":
		case "Glob":
			return { kind: "read", text: `Searched for ${text(input.pattern)}` };
		case "WebFetch":
			return { kind: "web", text: text(input.url) };
		case "WebSearch":
			return { kind: "web", text: `Searched for “${text(input.query)}”` };
		case "TodoWrite":
		case "ToolSearch":
			return null;
		default:
			return {
				kind: "tool",
				text: text(input.description) || name.split("__").slice(-2).join(" "),
			};
	}
}

export function claudeSteps(event: Fields): RunStep[] {
	if (event.type !== "assistant" || event.parent_tool_use_id) return [];
	const { content } = (event.message ?? {}) as { content?: unknown };
	if (!Array.isArray(content)) return [];
	return content.flatMap((block: Fields): RunStep[] => {
		if (block.type === "text")
			return [{ kind: "note", text: text(block.text) }];
		if (block.type !== "tool_use") return [];
		const step = claudeTool(text(block.name), (block.input ?? {}) as Fields);
		return step ? [step] : [];
	});
}

// Codex reports an item when it starts and again when it ends. Commands show
// at once, and the rest once there is something to show.
export function codexSteps(event: Fields): RunStep[] {
	const item = event.item as Fields | undefined;
	if (!item) return [];
	if (item.type === "command_execution")
		return event.type === "item.started"
			? [
					{
						kind: "command",
						text: text(item.command).replace(
							/^\/bin\/\w*sh -lc (['"])([\s\S]*)\1$/,
							"$2",
						),
					},
				]
			: [];
	if (event.type !== "item.completed") return [];
	switch (item.type) {
		case "agent_message":
			return [{ kind: "note", text: text(item.text) }];
		case "file_change": {
			const changes: Fields[] = Array.isArray(item.changes) ? item.changes : [];
			return changes.map(({ path }) => ({ kind: "edit", text: text(path) }));
		}
		case "web_search":
			return [{ kind: "web", text: `Searched for “${text(item.query)}”` }];
		case "mcp_tool_call":
			if (item.server === serverName)
				return [
					workspaceStep(text(item.tool), (item.arguments ?? {}) as Fields),
				];
			return item.server === "codex"
				? []
				: [{ kind: "tool", text: `${text(item.server)} ${text(item.tool)}` }];
		default:
			return [];
	}
}

const pause = 1000;
const batch = 100;

// Sends steps about once a second. The agent's last words are its reply, so
// they are held back until something follows them.
export function stepFeed(
	folder: string,
	send: (steps: RunStep[]) => Promise<void>,
) {
	let ready: RunStep[] = [];
	let words: RunStep | undefined;
	let timer: ReturnType<typeof setTimeout> | undefined;
	let sending = Promise.resolve();
	function flush(): Promise<void> {
		clearTimeout(timer);
		timer = undefined;
		const steps = ready.slice(0, batch);
		ready = ready.slice(batch);
		if (steps.length) sending = sending.then(() => send(steps).catch(() => {}));
		if (ready.length) return flush();
		return sending;
	}
	return {
		add(steps: readonly RunStep[]) {
			for (const step of steps) {
				const next = { ...step, text: tidy(step.text, folder) };
				if (!next.text) continue;
				if (words) ready.push(words);
				words = undefined;
				if (next.kind === "note") words = next;
				else ready.push(next);
			}
			timer ??= ready.length ? setTimeout(flush, pause) : undefined;
		},
		async end() {
			words = undefined;
			await flush();
		},
	};
}
