import { createFileRoute } from "@tanstack/react-router";
import { preloadFeed } from "@townsqr/client/feed";
import { api } from "#/lib/api.ts";

export const Route = createFileRoute("/$workspace/_feed/")({
	loader: ({ context }) =>
		preloadFeed(api, context.queryClient, {
			workspace: context.workspace,
			channel: null,
		}),
});
