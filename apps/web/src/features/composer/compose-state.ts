import { createContext, useContext } from "react";

export type ComposeState = {
	composing: boolean;
	setComposing: (composing: boolean) => void;
};

export const ComposeContext = createContext<ComposeState | null>(null);

export function useCompose() {
	const state = useContext(ComposeContext);
	if (!state) throw new Error("useCompose must be used inside WorkspaceShell");
	return state;
}
