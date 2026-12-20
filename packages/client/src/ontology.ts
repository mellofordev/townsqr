import { infiniteQueryOptions, queryOptions } from "@tanstack/react-query";
import type {
	LinkType,
	NodeId,
	OntologyFilters,
	OntologyNeighborhood,
	OntologyNode,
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

export function ontologyTriageOptions(
	api: Api,
	workspace: Workspace,
	nodeId: NodeId,
) {
	return queryOptions({
		queryKey: [...keys(workspace), "triage", nodeId],
		queryFn: () =>
			api.ontology.triage({ organizationId: workspace.id, nodeId }),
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

const relationLabels: Record<LinkType, [outgoing: string, incoming: string]> = {
	reply_to: ["replies to", "reply"],
	attaches: ["attaches", "attached to"],
	links_to: ["links to", "linked from"],
	answers: ["answers", "answered by"],
	resolves: ["resolves", "resolved by"],
	supersedes: ["supersedes", "superseded by"],
	duplicates: ["duplicates", "duplicated by"],
	contradicts: ["contradicts", "contradicted by"],
	follows_up: ["follows up on", "followed up by"],
	similar: ["similar to", "similar to"],
};

export function relationLabel(type: LinkType, incoming: boolean) {
	return relationLabels[type][incoming ? 1 : 0];
}

export type GraphEdge = {
	node: OntologyNode;
	type: LinkType;
	incoming: boolean;
	derived: boolean;
	confidence: number;
};

const priority: LinkType[] = [
	"supersedes",
	"answers",
	"resolves",
	"contradicts",
	"duplicates",
	"follows_up",
	"reply_to",
	"links_to",
	"attaches",
	"similar",
];

export function neighborhoodEdges({
	node,
	neighbors,
	links,
}: OntologyNeighborhood): GraphEdge[] {
	const byId = new Map(neighbors.map((item) => [item.id, item]));
	const best = new Map<NodeId, GraphEdge>();
	for (const item of links) {
		const incoming = item.to === node.id;
		const other = byId.get(incoming ? item.from : item.to);
		if (!other) continue;
		const current = best.get(other.id);
		if (
			current &&
			priority.indexOf(current.type) <= priority.indexOf(item.type)
		)
			continue;
		best.set(other.id, {
			node: other,
			type: item.type,
			incoming,
			derived: item.origin === "derived",
			confidence: item.confidence,
		});
	}
	return [...best.values()].sort(
		(a, b) => priority.indexOf(a.type) - priority.indexOf(b.type),
	);
}
