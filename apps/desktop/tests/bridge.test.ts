import type { AgentRun } from "@townsqr/contract/agent-runs";
import { workspaceId } from "@townsqr/contract/model";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { startBridge } from "../src/agents/bridge.ts";

class FakeSocket extends EventTarget {
	static OPEN = 1;
	static all: FakeSocket[] = [];
	readyState = 1;
	sent: string[] = [];
	onopen?: () => void;
	onmessage?: (event: { data: string }) => void;
	onclose?: (event: { code: number }) => void;
	constructor(readonly url: string) {
		super();
		FakeSocket.all.push(this);
		queueMicrotask(() => this.onopen?.());
	}
	send(data: string) {
		this.sent.push(data);
	}
	close() {
		this.readyState = 3;
	}
	call(event: object = { type: "agents.called" }) {
		this.onmessage?.({ data: JSON.stringify(event) });
	}
}

beforeEach(() => {
	FakeSocket.all = [];
	vi.stubGlobal("WebSocket", FakeSocket);
});
afterEach(() => {
	vi.unstubAllGlobals();
	vi.useRealTimers();
});

const studio = workspaceId.parse("studio");
const workspace = (id: string) =>
	({ id: workspaceId.parse(id), slug: `${id}-slug` }) as never;
const run = (id: string) => ({ id, lease: `${id}-lease` }) as AgentRun;

type Answer = Parameters<typeof startBridge>[0]["answer"];

function start(runs: AgentRun[], lane = (item: AgentRun) => item.id) {
	const list = vi.fn(async () => ({
		items: [workspace("studio")],
		defaultSlug: null,
	}));
	const claimRun = vi.fn(async () => runs.shift() ?? null);
	const keepRun = vi.fn(async () => {});
	const reportSteps = vi.fn(async () => {});
	const onActivity = vi.fn();
	const finishRun = vi.fn(async (_input: object) => {});
	const useTool = vi.fn(async () => ({ ok: true, text: "{}" }));
	const answer = vi.fn<Answer>((item, { finish }) =>
		finish({ outcome: "answered", body: item.id }),
	);
	const bridge = startBridge({
		api: {
			workspaces: { list },
			agents: { claimRun, keepRun, reportSteps, finishRun, useTool },
		},
		connect: async ({ organizationId }) => `ws://${organizationId}`,
		lane,
		answer,
		onActivity,
	});
	const ready = async () => {
		await bridge.refresh();
		await vi.waitFor(() => expect(FakeSocket.all[0]?.sent).toHaveLength(1));
	};
	return {
		...{ bridge, list, claimRun, keepRun, finishRun },
		...{ answer, onActivity, ready },
	};
}

function held() {
	let release = () => {};
	const until = new Promise<void>((resolve) => {
		release = resolve;
	});
	return { until, release };
}

test("waiting calls are all answered", async () => {
	const { bridge, claimRun, finishRun, ready } = start([run("a"), run("b")]);
	await ready();
	expect(FakeSocket.all[0]?.sent).toEqual(['{"type":"run-agents"}']);
	expect(claimRun).not.toHaveBeenCalled();
	FakeSocket.all[0]?.call();
	FakeSocket.all[0]?.call();
	await vi.waitFor(() => expect(finishRun).toHaveBeenCalledTimes(2));
	expect(finishRun).toHaveBeenLastCalledWith({
		organizationId: studio,
		id: "b",
		lease: "b-lease",
		result: { outcome: "answered", body: "b" },
	});
	bridge.close();
});

test("a question is answered during long work, but one project waits its turn", async () => {
	const { bridge, answer, finishRun, ready } = start(
		[run("work-1"), run("work-2"), run("question")],
		({ id }) => id.split("-")[0] ?? id,
	);
	const { until, release } = held();
	answer.mockImplementationOnce(async (item, { finish }) => {
		await until;
		await finish({ outcome: "answered", body: item.id });
	});
	await ready();
	FakeSocket.all[0]?.call();
	await vi.waitFor(() => expect(finishRun).toHaveBeenCalledTimes(1));
	expect(answer.mock.calls.map(([item]) => item.id)).toEqual([
		"work-1",
		"question",
	]);
	release();
	await vi.waitFor(() => expect(finishRun).toHaveBeenCalledTimes(3));
	expect(answer.mock.calls.at(-1)?.[0].id).toBe("work-2");
	bridge.close();
});

test("a rejected reply or a failed check does not stop later calls", async () => {
	vi.spyOn(console, "warn").mockImplementation(() => {});
	const { bridge, claimRun, finishRun, ready } = start([run("a"), run("b")]);
	claimRun.mockRejectedValueOnce(new Error("offline"));
	finishRun.mockRejectedValueOnce(new Error("expired"));
	await ready();
	FakeSocket.all[0]?.call();
	await vi.waitFor(() => expect(claimRun).toHaveBeenCalledTimes(1));
	await new Promise((done) => setTimeout(done));
	FakeSocket.all[0]?.call();
	await vi.waitFor(() => expect(finishRun).toHaveBeenCalledTimes(2));
	bridge.close();
});

test("a caller hears when no answer came", async () => {
	vi.spyOn(console, "warn").mockImplementation(() => {});
	const { bridge, finishRun, answer, ready } = start([run("a")]);
	answer.mockRejectedValueOnce(new Error("no Claude Code"));
	await ready();
	FakeSocket.all[0]?.call();
	await vi.waitFor(() => expect(finishRun).toHaveBeenCalledTimes(1));
	expect(finishRun).toHaveBeenCalledWith(
		expect.objectContaining({ result: { outcome: "failed" } }),
	);
	bridge.close();
});

test("work ends when its owner stops it or its request is gone", async () => {
	vi.useFakeTimers();
	const { bridge, finishRun, keepRun, answer } = start([run("a"), run("b")]);
	answer.mockImplementation(
		(_item, _actions, signal) =>
			new Promise((_, reject) => {
				signal.addEventListener("abort", () => reject(signal.reason));
			}),
	);
	await bridge.refresh();
	await vi.advanceTimersByTimeAsync(0);
	FakeSocket.all[0]?.call();
	await vi.advanceTimersByTimeAsync(0);
	expect(answer).toHaveBeenCalledTimes(2);
	keepRun.mockRejectedValueOnce({ code: "MESSAGE_CONFLICT" });
	await vi.advanceTimersByTimeAsync(60_000);
	expect(finishRun).toHaveBeenCalledTimes(1);
	bridge.stopWork();
	await vi.advanceTimersByTimeAsync(0);
	expect(finishRun).toHaveBeenCalledTimes(2);
	expect(finishRun).toHaveBeenLastCalledWith(
		expect.objectContaining({ result: { outcome: "stopped" } }),
	);
	bridge.close();
});

test("a stop from any device ends that run at once, and work keeps the computer awake", async () => {
	const ids = [crypto.randomUUID(), crypto.randomUUID()];
	const { bridge, answer, onActivity, ready } = start(ids.map(run));
	const signals: AbortSignal[] = [];
	answer.mockImplementation((_item, _actions, signal) => {
		signals.push(signal);
		return new Promise((_, reject) => {
			signal.addEventListener("abort", () => reject(signal.reason));
		});
	});
	await ready();
	FakeSocket.all[0]?.call();
	await vi.waitFor(() => expect(signals).toHaveLength(2));
	expect(answer.mock.calls[0]?.[3]).toBe("studio-slug");
	FakeSocket.all[0]?.call({ type: "agents.stopped", runIds: [ids[0]] });
	expect(signals.map((signal) => signal.aborted)).toEqual([true, false]);
	expect(onActivity).not.toHaveBeenCalledWith(false);
	FakeSocket.all[0]?.call({ type: "agents.stopped", runIds: [ids[1]] });
	await vi.waitFor(() => expect(onActivity).toHaveBeenLastCalledWith(false));
	bridge.close();
});

test("it reconnects after a drop and follows the person's workspaces", async () => {
	vi.useFakeTimers();
	const { bridge, list } = start([]);
	await bridge.refresh();
	await vi.advanceTimersByTimeAsync(0);
	FakeSocket.all[0]?.onclose?.({ code: 1006 });
	await vi.advanceTimersByTimeAsync(2000);
	expect(FakeSocket.all).toHaveLength(2);

	list.mockResolvedValue({ items: [workspace("other")], defaultSlug: null });
	await bridge.refresh();
	await vi.advanceTimersByTimeAsync(0);
	expect(FakeSocket.all.map(({ url }) => url)).toEqual([
		"ws://studio",
		"ws://studio",
		"ws://other",
	]);
	expect(FakeSocket.all[1]?.readyState).toBe(3);
	bridge.close();
	await vi.advanceTimersByTimeAsync(120_000);
	expect(FakeSocket.all).toHaveLength(3);
});
