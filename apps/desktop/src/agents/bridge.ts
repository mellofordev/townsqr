import type { Api } from "@townsqr/client/api";
import { openRoomSocket, type RoomSocket } from "@townsqr/client/room-socket";
import type { AgentRun, AgentRunResult } from "@townsqr/contract/agent-runs";
import type { AgentToolCall, ToolResult } from "@townsqr/contract/agent-tools";
import { hasErrorCode } from "@townsqr/contract/errors";
import type { WorkspaceId } from "@townsqr/contract/model";
import type { RunStep } from "@townsqr/contract/sessions";

type Options = {
	api: {
		workspaces: Pick<Api["workspaces"], "list">;
		agents: Pick<
			Api["agents"],
			"claimRun" | "keepRun" | "reportSteps" | "finishRun" | "useTool"
		>;
	};
	connect: Parameters<typeof openRoomSocket>[0]["connect"];
	// Runs that share a lane happen one after another.
	lane: (run: AgentRun) => string;
	// Without a finish, the caller is told that it failed. The signal aborts
	// when the request is gone or the owner stops it.
	answer: (
		run: AgentRun,
		actions: {
			use: (call: AgentToolCall) => Promise<ToolResult>;
			finish: (result: AgentRunResult) => Promise<void>;
			report: (steps: RunStep[]) => Promise<void>;
		},
		signal: AbortSignal,
		workspace: string,
	) => Promise<void>;
	onActivity?: (working: boolean) => void;
};

export type Bridge = ReturnType<typeof startBridge>;

const maxRuns = 6;
const keepInterval = 60_000;

// Listens in every workspace for calls to this person's agents.
export function startBridge(options: Options) {
	const { api, connect, lane, answer, onActivity } = options;
	const slugs = new Map<WorkspaceId, string>();
	const listeners = new Map<WorkspaceId, () => void>();
	const active = new Map<string, AbortController>();
	const lanes = new Map<string, Promise<void>>();
	const checking = new Set<WorkspaceId>();
	const again = new Set<WorkspaceId>();
	let closed = false;

	async function perform(
		organizationId: WorkspaceId,
		run: AgentRun,
		control: AbortController,
	) {
		const held = { organizationId, id: run.id, lease: run.lease };
		const keeping = setInterval(() => {
			api.agents.keepRun(held).catch((error) => {
				if (hasErrorCode(error, "MESSAGE_CONFLICT")) control.abort();
			});
		}, keepInterval);
		const name = lane(run);
		const before = lanes.get(name) ?? Promise.resolve();
		let finished = false;
		const finish = (result: AgentRunResult) => {
			finished = true;
			return api.agents.finishRun({ ...held, result });
		};
		const work = before.then(async () => {
			try {
				if (!control.signal.aborted)
					await answer(
						run,
						{
							use: (call) => api.agents.useTool({ ...held, call }),
							report: (steps) => api.agents.reportSteps({ ...held, steps }),
							finish,
						},
						control.signal,
						slugs.get(organizationId) ?? "",
					);
			} catch (error) {
				if (!control.signal.aborted) console.warn("Agent run failed", error);
			}
			if (!finished)
				await finish({
					outcome: control.signal.aborted ? "stopped" : "failed",
				}).catch(() => {});
			clearInterval(keeping);
		});
		lanes.set(name, work);
		await work;
		if (lanes.get(name) === work) lanes.delete(name);
	}

	async function check(id: WorkspaceId) {
		if (checking.has(id)) return void again.add(id);
		checking.add(id);
		try {
			while (!closed && listeners.has(id) && active.size < maxRuns) {
				again.delete(id);
				const run = await api.agents.claimRun({ organizationId: id });
				if (!run) {
					if (again.has(id)) continue;
					break;
				}
				const control = new AbortController();
				active.set(run.id, control);
				onActivity?.(true);
				void perform(id, run, control).finally(() => {
					active.delete(run.id);
					if (!active.size) onActivity?.(false);
					for (const workspace of listeners.keys()) void check(workspace);
				});
			}
		} catch (error) {
			console.warn("Agents could not check for work", error);
		} finally {
			checking.delete(id);
		}
	}

	function listen(id: WorkspaceId) {
		let socket: RoomSocket | undefined;
		let retry: ReturnType<typeof setTimeout> | undefined;
		let failures = 0;
		let stopped = false;
		const open = () => {
			const current = openRoomSocket({
				workspaceId: id,
				connect,
				onOpen() {
					failures = 0;
					current.send({ type: "run-agents" });
				},
				onEvent(event) {
					if (event.type === "agents.called") void check(id);
					if (event.type === "agents.stopped")
						for (const run of event.runIds) active.get(run)?.abort();
					if (event.type === "workspace.removed") stop();
				},
				onClose() {
					if (stopped) return;
					const backoff = Math.min(60_000, 1000 * 2 ** failures++);
					retry = setTimeout(open, backoff + Math.random() * 500);
				},
			});
			socket = current;
		};
		const stop = () => {
			stopped = true;
			clearTimeout(retry);
			socket?.close();
			listeners.delete(id);
		};
		listeners.set(id, stop);
		open();
	}

	const stopWork = () => {
		for (const control of active.values()) control.abort();
	};

	return {
		// Call when the signed-in person or their workspaces may have changed.
		async refresh() {
			const items = await api.workspaces.list().then(
				(list) => list.items,
				() => null,
			);
			if (closed || !items) return;
			for (const { id, slug } of items) slugs.set(id, slug);
			const ids = new Set(items.map((item) => item.id));
			for (const [id, stop] of [...listeners]) if (!ids.has(id)) stop();
			for (const id of ids) if (!listeners.has(id)) listen(id);
		},
		stopWork,
		close() {
			closed = true;
			for (const stop of [...listeners.values()]) stop();
			stopWork();
		},
	};
}
