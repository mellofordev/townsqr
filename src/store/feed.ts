import { infiniteQueryOptions, queryOptions } from "@tanstack/react-query";
import { findPeople, getFeed } from "#/functions/feed.ts";
import { workspaceKeys } from "#/store/query-keys.ts";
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
		queryFn: ({ pageParam }) =>
			getFeed({
				data: { organizationId, channelId, postId, before: pageParam },
			}),
		getNextPageParam: (last) => last.before,
	});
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
