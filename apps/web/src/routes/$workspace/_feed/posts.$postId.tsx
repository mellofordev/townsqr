import { createFileRoute } from "@tanstack/react-router";
import { preloadFeed } from "@townsqr/client/feed";
import { postId } from "@townsqr/contract/model";
import { api } from "#/lib/api.ts";

export const Route = createFileRoute("/$workspace/_feed/posts/$postId")({
	params: { parse: (params) => ({ postId: postId.parse(params.postId) }) },
	loader: ({ context, params }) =>
		preloadFeed(api, context.queryClient, {
			workspace: context.workspace,
			channel: null,
			postId: params.postId,
		}),
	head: () => ({ meta: [{ title: "Post | TownSqr" }] }),
});
