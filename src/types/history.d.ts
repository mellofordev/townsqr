import type { PostId } from "#/types/model.ts";

declare module "@tanstack/react-router" {
	interface HistoryState {
		fromFeed?: boolean;
		commentOn?: PostId;
	}
}
