import { queryOptions } from "@tanstack/react-query";
import type { DirectHistory as History } from "@townsqr/contract/direct-messages";
import type { MessageId } from "@townsqr/contract/model";
import type { Workspace } from "@townsqr/contract/workspace";
import type { Api } from "./api.ts";
import { routeQueryTiming, workspaceKeys } from "./query-keys.ts";

// Refresh just the latest page. Retain older messages when the pages overlap.
// After a long disconnect, restart at the latest page instead of showing a gap.
export function mergeHistory(loaded: History | undefined, latest: History) {
	if (!loaded || !latest.before) return latest;
	const overlap = loaded.messages.findIndex(
		(message) => message.id === latest.before,
	);
	if (overlap < 0) return latest;
	return {
		before: loaded.before,
		messages: [...loaded.messages.slice(0, overlap), ...latest.messages],
	};
}

export function directMessageOptions(
	api: Api,
	workspace: Workspace,
	peerId: string | null,
) {
	const queryKey = [
		...workspaceKeys(workspace.user.id, workspace.id).dms,
		"conversation",
		peerId,
	] as const;
	return queryOptions({
		queryKey,
		queryFn: async ({ client }) => {
			const latest = await api.dms.history({
				organizationId: workspace.id,
				peerId,
				before: null,
			});
			return mergeHistory(client.getQueryData<History>(queryKey), latest);
		},
		...routeQueryTiming,
	});
}

export function olderMessages(
	api: Api,
	workspace: Workspace,
	peerId: string | null,
	before: MessageId,
) {
	return api.dms.history({ organizationId: workspace.id, peerId, before });
}

export function inboxOptions(api: Api, workspace: Workspace) {
	return queryOptions({
		queryKey: [...workspaceKeys(workspace.user.id, workspace.id).dms, "inbox"],
		queryFn: () => api.dms.inbox({ organizationId: workspace.id }),
		...routeQueryTiming,
	});
}
