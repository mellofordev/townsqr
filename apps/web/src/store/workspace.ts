import type { Workspace } from "@townsqr/contract/workspace";
import { createContext, useContext } from "react";

export const WorkspaceContext = createContext<Workspace | null>(null);

export function useWorkspace() {
	const workspace = useContext(WorkspaceContext);
	if (!workspace) throw new Error("This view requires a workspace route");
	return workspace;
}
