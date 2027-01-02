import { QueryClient } from "@tanstack/react-query";
import { workspaceId } from "@townsqr/contract/model";
import type { RunStep, SessionDetail } from "@townsqr/contract/sessions";
import { expect, test, vi } from "vitest";
import { workspaceKeys } from "../src/query-keys.ts";
import { addSteps } from "../src/sessions.ts";

const scope = { userId: "ada", workspaceId: workspaceId.parse("studio") };
const step = (text: string): RunStep => ({ kind: "read", text });

function open(steps: RunStep[]) {
	const client = new QueryClient();
	const invalidate = vi.spyOn(client, "invalidateQueries");
	const keys = workspaceKeys(scope.userId, scope.workspaceId).sessions;
	const key = [...keys, "detail", "s1", 100];
	client.setQueryData(key, {
		runs: [{ id: "r1", agentId: "nova", startedAt: 1, steps }],
	} as Partial<SessionDetail>);
	const add = (from: number, ...names: string[]) =>
		addSteps(client, scope, {
			sessionId: "s1",
			runId: "r1",
			from,
			steps: names.map(step),
		});
	const shown = () =>
		client
			.getQueryData<SessionDetail>(key)
			?.runs[0]?.steps.map(({ text }) => text);
	return { add, shown, invalidate };
}

test("live steps are added once and in order", () => {
	const { add, shown, invalidate } = open([step("a")]);
	add(1, "b", "c");
	add(1, "b", "c");
	expect(shown()).toEqual(["a", "b", "c"]);
	expect(invalidate).not.toHaveBeenCalled();
});

test("a gap in the steps reloads the session", () => {
	const { add, shown, invalidate } = open([step("a")]);
	add(5, "f");
	expect(shown()).toEqual(["a"]);
	expect(invalidate).toHaveBeenCalledTimes(1);
});
