import { createFileRoute } from "@tanstack/react-router";
import { preloadFeed } from "@townsqr/client/feed";
import { postId } from "@townsqr/contract/model";
import { api } from "#/lib/api.ts";

export const Route = createFileRoute(
	"/$workspace/channels/$channelSlug/posts/$postId",
)({
	params: { parse: (params) => ({ postId: postId.parse(params.postId) }) },
	loader: ({ context, params }) =>
		preloadFeed(api, context.queryClient, {
			workspace: context.workspace,
			channel: context.channel,
			postId: params.postId,
		}),
});
