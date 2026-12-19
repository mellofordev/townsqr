import { useInfiniteQuery } from "@tanstack/react-query";
import { knowledgeOptions } from "@townsqr/client/knowledge";
import type { KnowledgeFilters } from "@townsqr/contract/knowledge";
import type { Workspace } from "@townsqr/contract/workspace";
import { useMemo } from "react";
import { api } from "#/lib/api.ts";

// A permissions update can arrive before the query refetch finishes.
export function useKnowledge(workspace: Workspace, filters: KnowledgeFilters) {
	const result = useInfiniteQuery(knowledgeOptions(api, workspace, filters));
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
