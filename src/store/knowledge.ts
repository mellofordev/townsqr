import { infiniteQueryOptions, useInfiniteQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import type { z } from "zod";
import { searchKnowledge } from "#/functions/knowledge.ts";
import { routeQueryTiming, workspaceKeys } from "#/store/query-keys.ts";
import type { knowledgeQuery } from "#/types/knowledge.ts";
import type { PostId } from "#/types/model.ts";
import type { Workspace } from "#/types/workspace.ts";

type Filters = Omit<
	z.infer<typeof knowledgeQuery>,
	"organizationId" | "before"
>;
const firstPage: PostId | undefined = undefined;

export function knowledgeOptions(workspace: Workspace, filters: Filters) {
	return infiniteQueryOptions({
		queryKey: [
			...workspaceKeys(workspace.user.id, workspace.id).knowledge,
			filters,
		],
		queryFn: ({ pageParam }) =>
			searchKnowledge({
				data: { ...filters, organizationId: workspace.id, before: pageParam },
			}),
		initialPageParam: firstPage,
		getNextPageParam: (page) => page.before,
		...(filters.term ? { gcTime: 0 } : routeQueryTiming),
	});
}

// A permissions update can arrive before the query refetch finishes.
export function useKnowledge(workspace: Workspace, filters: Filters) {
	const result = useInfiniteQuery(knowledgeOptions(workspace, filters));
	const sources = useMemo(() => {
		const visible = new Set(workspace.channels.map((channel) => channel.id));
		return (
			result.data?.pages
				.flatMap((page) => page.sources)
				.filter((source) => visible.has(source.inChannel.id)) ?? []
		);
	}, [workspace.channels, result.data]);
	return { result, sources };
}
