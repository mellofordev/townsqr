import { type QueryClient, queryOptions } from "@tanstack/react-query";
import type { WorkspaceId } from "@townsqr/contract/model";
import {
	type RunStep,
	type SessionDetail,
	sessionPage,
} from "@townsqr/contract/sessions";
import type { Workspace } from "@townsqr/contract/workspace";
import type { Api } from "./api.ts";
import { routeQueryTiming, workspaceKeys } from "./query-keys.ts";

const keysOf = ({ user, id }: Workspace) => workspaceKeys(user.id, id).sessions;

export function sessionsOptions(api: Api, workspace: Workspace) {
	return queryOptions({
		queryKey: [...keysOf(workspace), "list"],
		queryFn: () => api.sessions.list({ organizationId: workspace.id }),
		...routeQueryTiming,
	});
}

export function sessionOptions(
	api: Api,
	workspace: Workspace,
	sessionId: string,
	limit = sessionPage,
) {
	return queryOptions({
		queryKey: [...keysOf(workspace), "detail", sessionId, limit],
		queryFn: () =>
			api.sessions.get({ organizationId: workspace.id, sessionId, limit }),
		// Showing more of one session keeps what is on screen.
		placeholderData: (previous, query) =>
			query?.queryKey.at(-2) === sessionId ? previous : undefined,
		...routeQueryTiming,
	});
}

export function runStepsOptions(api: Api, workspace: Workspace, runId: string) {
	return queryOptions({
		queryKey: [...keysOf(workspace), "steps", runId],
		queryFn: () => api.sessions.steps({ organizationId: workspace.id, runId }),
		// Finished work never changes.
		staleTime: Number.POSITIVE_INFINITY,
	});
}

// A change can concern a session's place in the list or its content.
export function refreshSession(
	client: QueryClient,
	scope: { userId: string; workspaceId: WorkspaceId },
	sessionId: string,
) {
	const key = workspaceKeys(scope.userId, scope.workspaceId).sessions;
	void client.invalidateQueries({ queryKey: [...key, "list"] });
	void client.invalidateQueries({ queryKey: [...key, "detail", sessionId] });
}

// Steps arrive in order. One that does not fit means some were missed.
export function addSteps(
	client: QueryClient,
	scope: { userId: string; workspaceId: WorkspaceId },
	work: { sessionId: string; runId: string; from: number; steps: RunStep[] },
) {
	const queryKey = [
		...workspaceKeys(scope.userId, scope.workspaceId).sessions,
		"detail",
		work.sessionId,
	];
	let missed = false;
	client.setQueriesData<SessionDetail>({ queryKey }, (session) => {
		const run = session?.runs.find(({ id }) => id === work.runId);
		if (!session || !run || run.steps.length !== work.from) {
			missed ||= !!session && (run?.steps.length ?? 0) < work.from;
			return session;
		}
		return {
			...session,
			runs: session.runs.map((item) =>
				item === run ? { ...run, steps: [...run.steps, ...work.steps] } : item,
			),
		};
	});
	if (missed) void client.invalidateQueries({ queryKey });
}
