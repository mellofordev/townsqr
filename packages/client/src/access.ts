import { queryOptions } from "@tanstack/react-query";
import type { Channel, Workspace } from "@townsqr/contract/workspace";
import type { Api } from "./api.ts";
import { routeQueryTiming, workspaceKeys } from "./query-keys.ts";

export function workspaceAccessOptions(api: Api, workspace: Workspace) {
	return queryOptions({
		queryKey: workspaceKeys(workspace.user.id, workspace.id).workspaceAccess,
		queryFn: () => api.members.access({ organizationId: workspace.id }),
		...routeQueryTiming,
		retry: false,
		refetchInterval: 60_000,
	});
}

export function channelAccessOptions(
	api: Api,
	workspace: Workspace,
	channel: Channel,
) {
	return queryOptions({
		queryKey: [
			...workspaceKeys(workspace.user.id, workspace.id).access,
			channel.id,
		],
		queryFn: () =>
			api.channels.access({
				organizationId: workspace.id,
				channelId: channel.id,
			}),
		...routeQueryTiming,
		retry: false,
	});
}

export function invitePreviewOptions(api: Api, inviteCode: string) {
	return queryOptions({
		queryKey: ["invite-preview", inviteCode],
		queryFn: () => api.workspaces.previewInvite({ inviteCode }),
		staleTime: 60_000,
		retry: false,
	});
}
