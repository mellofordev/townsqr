import type { PostId } from "@townsqr/contract/model";

declare module "@tanstack/react-router" {
	interface HistoryState {
		fromFeed?: boolean;
		commentOn?: PostId;
		intro?: boolean;
	}
}
