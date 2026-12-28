import { useInfiniteQuery } from "@tanstack/react-query";
import { filesOptions } from "@townsqr/client/files";
import type { Workspace } from "@townsqr/contract/workspace";
import { api } from "#/lib/api.ts";

// A permissions update can arrive before the query refetch finishes.
export function useFiles(workspace: Workspace) {
	const result = useInfiniteQuery(filesOptions(api, workspace));
	const visible = new Set(workspace.channels.map((channel) => channel.id));
	const sources =
		result.data?.pages
			.flatMap((page) => page.sources)
			.filter((source) => visible.has(source.inChannel.id)) ?? [];
	return { result, sources };
}
