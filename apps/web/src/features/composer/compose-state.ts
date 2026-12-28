import { createContext, type RefObject, useContext } from "react";

export type ComposeState = {
	newPost: () => void;
	feedViewport: RefObject<HTMLElement | null>;
};

export const ComposeContext = createContext<ComposeState | null>(null);

export function useCompose() {
	const state = useContext(ComposeContext);
	if (!state) throw new Error("useCompose must be used inside WorkspaceShell");
	return state;
}
