import { createFileRoute, Navigate, redirect } from "@tanstack/react-router";
import { useEffect } from "react";
import { Feed } from "#/components/feed/feed.tsx";
import {
	FeedActions,
	PostBreadcrumb,
	useFeedControls,
} from "#/components/feed/feed-actions.tsx";
import { ChannelIcon } from "#/components/workspace/channel-icon.tsx";
import { ChannelMenu } from "#/components/workspace/channel-menu.tsx";
import { Navigation } from "#/components/workspace/navigation.tsx";
import { WorkspaceShell } from "#/components/workspace/shell.tsx";
import { useWorkspace } from "#/store/workspace.ts";
import { postSearch } from "#/types/posts.ts";

export const Route = createFileRoute("/_workspace/channels/$channelSlug")({
	validateSearch: postSearch,
	loader: ({ context, params }) => {
		const { workspace } = context;
		const channel = workspace.channels.find(
			(item) => item.slug === params.channelSlug,
		);
		if (!channel) throw redirect({ to: "/" });
		return { channelId: channel.id };
	},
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
	const { post } = Route.useSearch();
	const channel = workspace.channels.find((item) => item.id === channelId);
	const navigate = Route.useNavigate();
	const slug = channel?.slug;
	// A rename changes the URL while the composer and thread stay mounted.
	useEffect(() => {
		if (!slug || slug === channelSlug) return;
		void navigate({
			to: "/channels/$channelSlug",
			params: { channelSlug: slug },
			search: true,
			hash: true,
			state: true,
			replace: true,
			resetScroll: false,
		});
	}, [slug, channelSlug, navigate]);
	if (!channel) return <Navigate to="/" replace />;
	return (
		<WorkspaceShell
			workspace={workspace}
			section="home"
			sidebar={(close) => (
				<Navigation workspace={workspace} channel={channel} close={close} />
			)}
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
				<FeedActions
					workspace={workspace}
					channel={channel}
					postId={post}
					controls={controls}
				/>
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
		</WorkspaceShell>
	);
}
