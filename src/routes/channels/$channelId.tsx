import { createFileRoute, redirect } from "@tanstack/react-router";
import { WorkspacePage } from "#/components/workspace.tsx";
import { requireWorkspaceRoute } from "#/lib/route-guards.ts";
import { postSearch } from "#/types/model.ts";

export const Route = createFileRoute("/channels/$channelId")({
	validateSearch: postSearch,
	loader: async ({ context, params }) => {
		const { workspace } = await requireWorkspaceRoute({ context });
		const channel = workspace.channels.find(
			(item) => item.slug === params.channelId,
		);
		if (!channel) throw redirect({ to: "/" });
		return { workspace, channel };
	},
	component: ChannelPage,
	head: ({ params }) => ({
		meta: [{ title: `#${params.channelId} | TownSqr` }],
	}),
});

function ChannelPage() {
	const { workspace, channel } = Route.useLoaderData();
	return (
		<WorkspacePage
			postId={Route.useSearch().post}
			workspace={workspace}
			channel={channel}
		/>
	);
}
