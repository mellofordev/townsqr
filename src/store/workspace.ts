import type { QueryClient } from "@tanstack/react-query";
import { queryOptions } from "@tanstack/react-query";
import { createContext, useContext } from "react";
import { getWorkspaceSummary } from "#/functions/workspace.ts";
import { userKeys } from "#/store/query-keys.ts";
import type { Workspace } from "#/types/workspace.ts";

export function workspaceOptions(userId: string) {
	return queryOptions({
		queryKey: userKeys(userId).workspace,
		queryFn: () => getWorkspaceSummary(),
		staleTime: 15_000,
	});
}

export function invalidateWorkspace(client: QueryClient, workspace: Workspace) {
	return client.invalidateQueries({
		queryKey: userKeys(workspace.user.id).workspace,
	});
}

export const WorkspaceContext = createContext<Workspace | null>(null);

export function useWorkspace() {
	const workspace = useContext(WorkspaceContext);
	if (!workspace) throw new Error("This view requires a workspace route");
	return workspace;
}
