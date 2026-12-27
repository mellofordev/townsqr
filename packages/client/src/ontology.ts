import { infiniteQueryOptions, queryOptions } from "@tanstack/react-query";
import type {
	NodeId,
	OntologyFilters,
	Relation,
} from "@townsqr/contract/ontology";
import type { Workspace } from "@townsqr/contract/workspace";
import type { Api } from "./api.ts";
import { routeQueryTiming, workspaceKeys } from "./query-keys.ts";

const firstPage: NodeId | undefined = undefined;

function keys(workspace: Workspace) {
	return workspaceKeys(workspace.user.id, workspace.id).ontology;
}

export function ontologySearchOptions(
	api: Api,
	workspace: Workspace,
	filters: OntologyFilters,
) {
	return infiniteQueryOptions({
		queryKey: [...keys(workspace), "search", filters],
		queryFn: ({ pageParam }) =>
			api.ontology.search({
				...filters,
				organizationId: workspace.id,
				before: pageParam,
			}),
		initialPageParam: firstPage,
		getNextPageParam: (page) => page.before ?? undefined,
		...(filters.query ? { gcTime: 0 } : routeQueryTiming),
	});
}

export function ontologyNodeOptions(
	api: Api,
	workspace: Workspace,
	nodeId: NodeId,
) {
	return queryOptions({
		queryKey: [...keys(workspace), "node", nodeId],
		queryFn: () => api.ontology.node({ organizationId: workspace.id, nodeId }),
		...routeQueryTiming,
	});
}

export function ontologyCatchUpOptions(api: Api, workspace: Workspace) {
	return queryOptions({
		queryKey: [...keys(workspace), "catch-up"],
		queryFn: () => api.ontology.catchUp({ organizationId: workspace.id }),
		...routeQueryTiming,
	});
}

const relationLabels: Record<Relation, [outgoing: string, incoming: string]> = {
	reply_to: ["replies to", "reply"],
	attaches: ["attaches", "attached to"],
	links_to: ["links to", "linked from"],
	related: ["related to", "related to"],
};

export function relationLabel(type: Relation, incoming: boolean) {
	return relationLabels[type][incoming ? 1 : 0];
}
