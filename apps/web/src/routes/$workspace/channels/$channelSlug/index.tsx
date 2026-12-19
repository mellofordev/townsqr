import { createFileRoute } from "@tanstack/react-router";
import { preloadFeed } from "@townsqr/client/feed";
import { api } from "#/lib/api.ts";

export const Route = createFileRoute("/$workspace/channels/$channelSlug/")({
	loader: ({ context }) =>
		preloadFeed(api, context.queryClient, {
			workspace: context.workspace,
			channel: context.channel,
		}),
});
