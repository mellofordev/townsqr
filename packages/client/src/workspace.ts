import { type QueryClient, queryOptions } from "@tanstack/react-query";
import type { Workspace } from "@townsqr/contract/workspace";
import type { Api } from "./api.ts";
import { userKeys } from "./query-keys.ts";

export function workspaceListOptions(api: Api, userId: string) {
	return queryOptions({
		queryKey: [...userKeys(userId).workspace, "list"],
		queryFn: () => api.workspaces.list(),
		staleTime: 15_000,
	});
}

export function workspaceOptions(api: Api, userId: string, slug: string) {
	return queryOptions({
		queryKey: [...userKeys(userId).workspace, "summary", slug],
		queryFn: () => api.workspaces.get({ slug }),
		staleTime: 15_000,
		retry: false,
	});
}

export function workspacePeopleOptions(api: Api, workspace: Workspace) {
	return queryOptions({
		queryKey: [
			...userKeys(workspace.user.id).workspace,
			workspace.id,
			"people",
		],
		queryFn: () => api.workspaces.people({ organizationId: workspace.id }),
		staleTime: 15_000,
	});
}

export function invalidateWorkspace(client: QueryClient, workspace: Workspace) {
	return client.invalidateQueries({
		queryKey: userKeys(workspace.user.id).workspace,
	});
}
