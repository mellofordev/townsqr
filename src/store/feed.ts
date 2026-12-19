import {
	infiniteQueryOptions,
	type QueryClient,
	queryOptions,
} from "@tanstack/react-query";
import { findPeople, getFeed } from "#/functions/feed.ts";
import { routeQueryTiming, workspaceKeys } from "#/store/query-keys.ts";
import type { ChannelId, PostId } from "#/types/model.ts";
import type { Workspace, WorkspaceView } from "#/types/workspace.ts";

const firstPage: PostId | null = null;
export function feedOptions({
	workspace,
	channel,
	postId,
}: WorkspaceView & { postId?: PostId }) {
	const {
		id: organizationId,
		user: { id: userId },
	} = workspace;
	const channelId = channel?.id ?? null;
	return infiniteQueryOptions({
		queryKey: [
			...workspaceKeys(userId, organizationId).feed,
			channelId,
			postId,
		],
		initialPageParam: firstPage,
		staleTime: routeQueryTiming.staleTime,
		queryFn: ({ pageParam }) =>
			getFeed({
				data: { organizationId, channelId, postId, before: pageParam },
			}),
		getNextPageParam: (last) => last.before,
	});
}

export async function preloadFeed(
	client: QueryClient,
	view: WorkspaceView & { postId?: PostId },
) {
	const options = feedOptions(view);
	// A long feed can contain many pages. Show cached posts immediately and
	// let the mounted query refresh them without blocking Back navigation.
	if (!client.getQueryData(options.queryKey))
		await client.prefetchInfiniteQuery(options);
}

export function mentionOptions(
	workspace: Workspace,
	channelId: ChannelId | undefined,
	term: string,
) {
	return queryOptions({
		queryKey: [
			...workspaceKeys(workspace.user.id, workspace.id).mentions,
			channelId,
			term,
		],
		gcTime: 0,
		retry: false,
		queryFn: () =>
			channelId
				? findPeople({
						data: { organizationId: workspace.id, channelId, term },
					})
				: [],
	});
}
