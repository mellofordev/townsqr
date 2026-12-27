import { queryOptions } from "@tanstack/react-query";
import type { Workspace } from "@townsqr/contract/workspace";
import type { Api } from "./api.ts";
import { userKeys } from "./query-keys.ts";

export function customEmojiOptions(api: Api, workspace: Workspace) {
	return queryOptions({
		queryKey: [...userKeys(workspace.user.id).workspace, workspace.id, "emoji"],
		queryFn: () => api.emoji.list({ organizationId: workspace.id }),
		staleTime: 60_000,
	});
}
