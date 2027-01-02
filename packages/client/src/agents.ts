import { type QueryClient, queryOptions } from "@tanstack/react-query";
import { type AgentProfile, agentProducts } from "@townsqr/contract/agents";
import type { Workspace } from "@townsqr/contract/workspace";
import type { Api } from "./api.ts";
import { refreshDirectMessages } from "./query-keys.ts";
import { invalidateWorkspace, workspacePeopleOptions } from "./workspace.ts";

// How settings tell members apart: an address for people, the
// product and owner for agents.
export function memberDetail(member: {
	email: string | null;
	agent?: AgentProfile;
}) {
	const { agent, email } = member;
	return agent
		? `${agentProducts[agent.kind]} · ${agent.owner.name}`
		: (email ?? "");
}

export function myAgentOptions(api: Api, workspace: Workspace) {
	return queryOptions({
		...workspacePeopleOptions(api, workspace),
		select: (people) =>
			people.flatMap(({ agent, ...person }) =>
				agent?.owner.memberId === workspace.user.memberId
					? [{ ...person, agent }]
					: [],
			),
	});
}

export function invalidateAgents(client: QueryClient, workspace: Workspace) {
	return Promise.all([
		invalidateWorkspace(client, workspace),
		refreshDirectMessages(client, workspace.user.id, workspace.id),
	]);
}
