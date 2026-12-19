import { infiniteQueryOptions } from "@tanstack/react-query";
import type { KnowledgeFilters } from "@townsqr/contract/knowledge";
import type { PostId } from "@townsqr/contract/model";
import type { Workspace } from "@townsqr/contract/workspace";
import type { Api } from "./api.ts";
import { routeQueryTiming, workspaceKeys } from "./query-keys.ts";

const firstPage: PostId | undefined = undefined;

export function knowledgeOptions(
	api: Api,
	workspace: Workspace,
	filters: KnowledgeFilters,
) {
	return infiniteQueryOptions({
		queryKey: [
			...workspaceKeys(workspace.user.id, workspace.id).knowledge,
			filters,
		],
		queryFn: ({ pageParam }) =>
			api.knowledge.search({
				...filters,
				organizationId: workspace.id,
				before: pageParam,
			}),
		initialPageParam: firstPage,
		getNextPageParam: (page) => page.before ?? undefined,
		...(filters.term ? { gcTime: 0 } : routeQueryTiming),
	});
}
