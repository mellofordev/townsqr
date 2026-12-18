import { infiniteQueryOptions, queryOptions } from "@tanstack/react-query";
import type { z } from "zod";
import { findPeople, getFeed } from "#/functions/feed.ts";
import { workspaceKeys } from "#/store/query-keys.ts";
import type { ChannelId, feedPage, PostId } from "#/types/model.ts";
import type { Workspace } from "#/types/workspace.ts";

const firstPage: PostId | null = null;
export function feedOptions(
	scope: Omit<z.infer<typeof feedPage>, "before"> & { userId: string },
) {
	const { organizationId, channelId, userId, postId } = scope;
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
