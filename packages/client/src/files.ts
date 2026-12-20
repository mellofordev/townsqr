import { infiniteQueryOptions } from "@tanstack/react-query";
import type { PostId } from "@townsqr/contract/model";
import type { Workspace } from "@townsqr/contract/workspace";
import type { Api } from "./api.ts";
import { routeQueryTiming, workspaceKeys } from "./query-keys.ts";

const firstPage: PostId | undefined = undefined;

export function filesOptions(api: Api, workspace: Workspace) {
	return infiniteQueryOptions({
		queryKey: workspaceKeys(workspace.user.id, workspace.id).files,
		queryFn: ({ pageParam }) =>
			api.posts.files({ organizationId: workspace.id, before: pageParam }),
		initialPageParam: firstPage,
		getNextPageParam: (page) => page.before ?? undefined,
		...routeQueryTiming,
	});
}
