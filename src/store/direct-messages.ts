import { queryOptions } from "@tanstack/react-query";
import {
	getDirectInbox,
	getDirectMessages,
} from "#/functions/direct-messages.ts";
import { workspaceKeys } from "#/store/query-keys.ts";
import type { DirectHistory as History } from "#/types/direct-messages.ts";
import type { Workspace } from "#/types/workspace.ts";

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
			const latest = await getDirectMessages({
				data: { organizationId: workspace.id, peerId, before: null },
			});
			return mergeHistory(client.getQueryData<History>(queryKey), latest);
		},
		gcTime: 0,
	});
}

export function inboxOptions(workspace: Workspace) {
	return queryOptions({
		queryKey: [...workspaceKeys(workspace.user.id, workspace.id).dms, "inbox"],
		queryFn: () => getDirectInbox({ data: { organizationId: workspace.id } }),
		gcTime: 0,
	});
}
