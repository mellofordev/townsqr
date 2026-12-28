import {
	infiniteQueryOptions,
	type QueryClient,
	queryOptions,
} from "@tanstack/react-query";
import type { ChannelId, PostId } from "@townsqr/contract/model";
import type { Emoji } from "@townsqr/contract/posts";
import type { Workspace, WorkspaceView } from "@townsqr/contract/workspace";
import type { Api } from "./api.ts";
import { routeQueryTiming, workspaceKeys } from "./query-keys.ts";

type FeedView = WorkspaceView & { postId?: PostId };
const firstPage: PostId | null = null;

export function feedOptions(
	api: Api,
	{ workspace, channel, postId }: FeedView,
) {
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
		// Workspace sync replays missed changes, so focus need not reload every page.
		refetchOnWindowFocus: false,
		queryFn: ({ pageParam }) =>
			api.posts.feed({ organizationId, channelId, postId, before: pageParam }),
		getNextPageParam: (last) => last.before,
	});
}

export async function preloadFeed(
	api: Api,
	client: QueryClient,
	view: FeedView,
) {
	const options = feedOptions(api, view);
	// A long feed can contain many pages. Show cached posts immediately and
	// let the mounted query refresh them without blocking Back navigation.
	if (!client.getQueryData(options.queryKey))
		await client.prefetchInfiniteQuery(options);
}

export function mentionOptions(
	api: Api,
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
				? api.posts.mentionCandidates({
						organizationId: workspace.id,
						channelId,
						term,
					})
				: [],
	});
}

export function reactorOptions(
	api: Api,
	workspace: Workspace,
	postId: PostId,
	emoji: Emoji,
) {
	return queryOptions({
		queryKey: [
			...workspaceKeys(workspace.user.id, workspace.id).reactors,
			postId,
			emoji,
		],
		staleTime: 60_000,
		queryFn: () =>
			api.posts.reactors({ organizationId: workspace.id, postId, emoji }),
	});
}
