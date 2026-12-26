import {
	createFileRoute,
	Navigate,
	Outlet,
	redirect,
	useNavigate,
	useParams,
} from "@tanstack/react-router";
import { useEffect } from "react";
import { ChannelIcon } from "#/components/channel-icon.tsx";
import { ChannelNotifications } from "#/features/activity/channel-notifications.tsx";
import { ChannelMenu } from "#/features/feed/channel-menu.tsx";
import { Feed } from "#/features/feed/feed.tsx";
import {
	FeedActions,
	PostBreadcrumb,
	useFeedControls,
} from "#/features/feed/feed-actions.tsx";
import { WorkspacePanel } from "#/features/workspace/shell.tsx";
import { useWorkspace } from "#/store/workspace.ts";

export const Route = createFileRoute("/$workspace/channels/$channelSlug")({
	beforeLoad: ({ context, params }) => {
		const channel = context.workspace.channels.find(
			(item) => item.slug === params.channelSlug,
		);
		if (!channel)
			throw redirect({
				to: "/$workspace",
				params: { workspace: params.workspace },
			});
		return { channel };
	},
	loader: ({ context }) => ({ channelId: context.channel.id }),
	component: ChannelPage,
	head: ({ params }) => ({
		meta: [{ title: `#${params.channelSlug} | TownSqr` }],
	}),
});

function ChannelPage() {
	const workspace = useWorkspace();
	const controls = useFeedControls();
	const { channelId } = Route.useLoaderData();
	const { channelSlug } = Route.useParams();
	const post = useParams({ strict: false, select: (params) => params.postId });
	const channel = workspace.channels.find((item) => item.id === channelId);
	const navigate = useNavigate();
	const slug = channel?.slug;
	// A rename changes the URL while the composer and thread stay mounted.
	useEffect(() => {
		if (!slug || slug === channelSlug) return;
		void navigate({
			to: ".",
			params: (current) => ({ ...current, channelSlug: slug }),
			hash: true,
			state: true,
			replace: true,
			resetScroll: false,
		});
	}, [slug, channelSlug, navigate]);
	if (!channel)
		return (
			<Navigate
				to="/$workspace"
				params={{ workspace: workspace.slug }}
				replace
			/>
		);
	return (
		<WorkspacePanel
			leading={post && <PostBreadcrumb channel={channel} />}
			title={
				<>
					<ChannelIcon
						channel={channel}
						className="ml-1 size-4 shrink-0 text-muted-foreground"
					/>
					<h1 className="truncate px-1 text-md font-medium">{channel.name}</h1>
					{workspace.canManageWorkspace && <ChannelMenu channel={channel} />}
				</>
			}
			actions={
				<>
					{!post && (
						<ChannelNotifications workspace={workspace} channel={channel} />
					)}
					<FeedActions
						workspace={workspace}
						channel={channel}
						postId={post}
						controls={controls}
					/>
				</>
			}
		>
			<Feed
				key={channel.id}
				workspace={workspace}
				channel={channel}
				postId={post}
				viewport={controls.viewport}
				display={controls.display}
				onNewPost={controls.newPost}
			/>
			<Outlet />
		</WorkspacePanel>
	);
}
