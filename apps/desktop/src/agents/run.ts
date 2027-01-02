import { mkdir, mkdtemp, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type {
	AgentRun,
	AgentRunResult,
	RunnableKind,
} from "@townsqr/contract/agent-runs";
import { type AgentTool, agentTools } from "@townsqr/contract/agent-tools";
import type { RunStep } from "@townsqr/contract/sessions";
import { claudeCode } from "./claude.ts";
import { codex } from "./codex.ts";
import { AgentProblem } from "./process.ts";
import {
	instructions,
	isQuiet,
	prompt,
	revealsAccount,
	saveRequest,
	trimmed,
} from "./question.ts";
import type { AgentMemory } from "./settings.ts";
import { stepFeed } from "./steps.ts";
import { serveTools, type UseTool } from "./tool-server.ts";

export type Session = {
	// Sends a message and returns the agent's final words.
	ask: (text: string) => Promise<string>;
	// The product's own name for this conversation, to continue it later.
	id: () => string | undefined;
	close: () => void;
	// The owner's account address, when the product shows it to the model.
	secret?: string;
};

export type Provider = {
	open: (options: {
		run: AgentRun;
		folder: string;
		temporary: string;
		system: string;
		tools: { url: string; token: string; names: readonly AgentTool[] };
		resume?: string;
		access: AgentMemory["access"];
		onSteps: (steps: readonly RunStep[]) => void;
		signal: AbortSignal;
	}) => Promise<Session>;
};

const providers: Record<RunnableKind, Provider> = {
	"claude-code": claudeCode,
	codex,
};

const ignore = async () => {};
const minute = 60 * 1000;
const patience = {
	answer: 4 * minute,
	work: 3 * 60 * minute,
	notes: 3 * minute,
};

function toolsFor(run: AgentRun) {
	return (Object.keys(agentTools) as AgentTool[]).filter((name) => {
		if (name === "ask_agent") return run.trusted && run.colleagues.length > 0;
		if (name === "post_message") return run.trusted && run.place !== "channel";
		return name !== "save_page" || run.memory !== null;
	});
}

type Actions = {
	use: UseTool;
	// Resolves once the reply is posted, and only then are notes saved.
	finish: (result: AgentRunResult) => Promise<void>;
	report: (steps: RunStep[]) => Promise<void>;
};

const visible = new Set(["save_page", "ask_agent", "post_message"]);

// Work happens in the folder its owner chose, with the owner's own tools. An
// answer for anyone else starts in an empty folder, with nothing but TownSqr.
export async function runAgent(
	run: AgentRun,
	{ use, finish, report }: Actions,
	memory: AgentMemory,
	signal: AbortSignal,
) {
	const temporary = await mkdtemp(join(tmpdir(), "townsqr-agent-"));
	const late = new AbortController();
	const wait = (time: number) =>
		setTimeout(() => late.abort(new Error("This took too long.")), time);
	let timer = wait(run.trusted ? patience.work : patience.answer);
	const names = toolsFor(run);
	let secret = "";
	// What the agent read. An address in there is not the owner's secret.
	let seen = "";
	const tools = await serveTools(names, async (call) => {
		if (
			visible.has(call.tool) &&
			revealsAccount(JSON.stringify(call.input), seen, secret)
		)
			return { ok: false, text: "Leave account details out." };
		const result = await use(call);
		seen += result.text;
		return result;
	});
	let session: Session | undefined;
	try {
		const project = run.trusted ? memory.folder : null;
		const folder = run.trusted ? (project ?? memory.home) : temporary;
		if (run.trusted && !project) await mkdir(folder, { recursive: true });
		const exists = await stat(folder).then(
			(found) => found.isDirectory(),
			() => false,
		);
		if (!exists)
			throw new AgentProblem(
				`The project folder ${folder} is gone. Choose another in Settings → Agents.`,
			);

		// Only a session shows its steps. A channel would show them to everyone.
		const feed = stepFeed(folder, run.place === "session" ? report : ignore);
		const open = (resume?: string) =>
			providers[run.agent.kind].open({
				run,
				folder,
				temporary,
				system: instructions(run, project),
				tools: { ...tools, names },
				resume,
				access: memory.access,
				onSteps: feed.add,
				signal: AbortSignal.any([signal, late.signal]),
			});
		const earlier = run.trusted ? memory.session(folder) : undefined;
		const first = async (resume?: typeof earlier) => {
			session = await open(resume?.id);
			secret = session.secret ?? "";
			const text = prompt(run, resume?.seen);
			seen += text;
			return session.ask(text);
		};
		// A session can be gone or too old to continue. The thread holds
		// everything a new one needs.
		const text = await first(earlier).catch((error) => {
			if (!earlier || signal.aborted || late.signal.aborted) throw error;
			session?.close();
			return first();
		});
		if (revealsAccount(text, seen, secret))
			throw new AgentProblem(
				"The answer contained your account’s email address, so it wasn’t posted.",
			);
		clearTimeout(timer);
		const remember = () => {
			const id = session?.id();
			if (run.trusted && id) memory.keep({ id, folder, seen: run.requestMark });
		};
		remember();
		await feed.end();
		await finish(
			isQuiet(run, text)
				? { outcome: "quiet" }
				: { outcome: "answered", body: trimmed(text) },
		);
		if (!run.memory || isQuiet(run, text)) return;
		// Notes are a bonus. Their failure must not look like a missing reply.
		timer = wait(patience.notes);
		await session?.ask(saveRequest(run)).catch((error) => {
			if (!signal.aborted) console.warn("Notes were not saved", error);
		});
		remember();
	} finally {
		clearTimeout(timer);
		session?.close();
		tools.close();
		await rm(temporary, { recursive: true, force: true });
	}
}
