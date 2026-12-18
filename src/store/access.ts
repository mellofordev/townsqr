import { queryOptions } from "@tanstack/react-query";
import { getChannelAccess } from "#/functions/channel-access.ts";
import { getWorkspaceAccess } from "#/functions/workspace-admin.ts";
import { workspaceKeys } from "#/store/query-keys.ts";
import type { Channel, Workspace } from "#/types/workspace.ts";

export function workspaceAccessOptions(workspace: Workspace) {
	return queryOptions({
		queryKey: workspaceKeys(workspace.user.id, workspace.id).workspaceAccess,
		queryFn: () =>
			getWorkspaceAccess({ data: { organizationId: workspace.id } }),
		gcTime: 0,
		retry: false,
		refetchInterval: 60_000,
	});
}
export function channelAccessOptions(workspace: Workspace, channel: Channel) {
	return queryOptions({
		queryKey: [
			...workspaceKeys(workspace.user.id, workspace.id).access,
			channel.id,
		],
		queryFn: () =>
			getChannelAccess({
				data: { organizationId: workspace.id, channelId: channel.id },
			}),
		gcTime: 0,
		retry: false,
	});
}
