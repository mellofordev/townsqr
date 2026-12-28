import { useInfiniteQuery } from "@tanstack/react-query";
import { useNavigate, useRouter } from "@tanstack/react-router";
import { feedOptions } from "@townsqr/client/feed";
import { conversations } from "@townsqr/client/posts";
import type { PostId } from "@townsqr/contract/model";
import type { Post } from "@townsqr/contract/posts";
import type { Workspace, WorkspaceView } from "@townsqr/contract/workspace";
import { Fragment, type RefObject } from "react";
import { EmptyState } from "#/components/empty-state.tsx";
import { PlusIcon } from "#/components/icons.tsx";
import { Button } from "#/components/ui/button.tsx";
import { ScrollArea } from "#/components/ui/scroll-area.tsx";
import { useReadOnView } from "#/features/activity/use-activity.ts";
import { FeedRail } from "#/features/feed/feed-rail.tsx";
import type { FeedDisplay } from "#/features/feed/post.tsx";
import { FeedPost } from "#/features/feed/post.tsx";
import { dayLabel } from "#/features/feed/post-time.tsx";
import { useToday } from "#/hooks/use-now.ts";
import { api } from "#/lib/api.ts";
import { feedLink, postLink } from "#/lib/links.ts";
import { PostView } from "./post-view.tsx";

type FeedProps = WorkspaceView & {
	viewport: RefObject<HTMLElement | null>;
	postId?: PostId;
	display: FeedDisplay;
	onNewPost: () => void;
};

function emptyFeedTitle(
	workspace: WorkspaceView["workspace"],
	channel: WorkspaceView["channel"],
) {
	if (!workspace.channels.length) return "No channels yet";
	return channel ? `Welcome to #${channel.name}` : "Your feed";
}

function emptyFeedHint(
	workspace: WorkspaceView["workspace"],
	channel: WorkspaceView["channel"],
) {
	if (!workspace.channels.length)
		return workspace.canManageWorkspace
			? "Channels keep conversations organized by topic. Use the + beside Channels to create the first one."
			: "Channels keep conversations organized by topic. A workspace admin can create the first one.";
	if (channel)
		return "This is the start of the channel. Share an update, ask a question or start a Town to talk it through live.";
	return "Posts from every channel you’re in land here, newest first. Share an update to get the conversation going.";
}

// The updated channel list can arrive before a cached feed has refreshed.
function visibleEntries(workspace: Workspace, posts: Post[]) {
	const visible = new Set(workspace.channels.map((item) => item.id));
	return conversations(posts).filter((entry) => visible.has(entry.channelId));
}

// Query keeps an unchanged page's posts identical, so an update renders only
// the page it touched.
function FeedPage({
	workspace,
	channel,
	posts,
	previousDay,
	display,
}: WorkspaceView & {
	posts: Post[];
	previousDay?: string;
	display: FeedDisplay;
}) {
	const today = useToday();
	const navigate = useNavigate();
	const entries = visibleEntries(workspace, posts);
	return entries.map((entry, index) => {
		const day = entry.createdAt.toDateString();
		const before = index
			? entries[index - 1]?.createdAt.toDateString()
			: previousDay;
		return (
			<Fragment key={entry.id}>
				{display.groupByDay && day !== before && (
					<h2 className="px-3 pt-6 pb-1 text-xs font-medium text-muted-foreground sm:px-4">
						{dayLabel(entry.createdAt, today)}
					</h2>
				)}
				<FeedPost
					workspace={workspace}
					entry={entry}
					source={
						channel
							? undefined
							: workspace.channels.find((item) => item.id === entry.channelId)
					}
					display={display}
					onReply={(parent) =>
						void navigate({
							...postLink(workspace.slug, channel?.slug ?? null, entry.id),
							state: { fromFeed: true, commentOn: parent.id },
							resetScroll: false,
						})
					}
				/>
			</Fragment>
		);
	});
}

export function Feed({
	workspace,
	channel,
	viewport,
	postId,
	display,
	onNewPost,
}: FeedProps) {
	useReadOnView(workspace, postId ? { kind: "thread", rootId: postId } : null);
	const feed = useInfiniteQuery({
		...feedOptions(api, { workspace, channel }),
		enabled: !postId,
	});
	const pages =
		feed.data?.pages.map((page) => visibleEntries(workspace, page.posts)) ?? [];
	const entries = pages.flat();
	const navigate = useNavigate();
	const router = useRouter();
	return (
		<>
			<div hidden={!!postId} className="flex min-h-0 flex-1">
				<ScrollArea
					className="min-w-0"
					viewport={
						<section
							ref={viewport}
							aria-label="Feed posts"
							data-scroll-restoration-id="feed"
						/>
					}
				>
					<div className="flex min-h-full w-full justify-center px-[clamp(0.25rem,1.5vw,1rem)] xl:pl-8">
						<div className="flex min-w-0 max-w-[46rem] flex-1 flex-col pt-2 pb-10 sm:pt-4">
							{feed.isPending && (
								<output className="ui-delayed py-10 text-center text-sm text-muted-foreground">
									Loading posts…
								</output>
							)}
							{feed.isError && (
								<div
									role="alert"
									className="flex items-center justify-center gap-3 py-8 text-sm"
								>
									Could not load posts.
									<Button
										variant="outline"
										size="sm"
										onClick={() => void feed.refetch()}
									>
										Try again
									</Button>
								</div>
							)}
							{feed.isSuccess && !entries.length && (
								<EmptyState
									painting={workspace.channels.length ? "posts" : "channels"}
									title={emptyFeedTitle(workspace, channel)}
									actions={
										workspace.channels.length > 0 && (
											<Button onClick={onNewPost}>
												<PlusIcon />
												Write the first post
											</Button>
										)
									}
								>
									{emptyFeedHint(workspace, channel)}
								</EmptyState>
							)}
							{feed.data?.pages.map((page, index) => (
								<FeedPage
									key={String(feed.data.pageParams[index])}
									workspace={workspace}
									channel={channel}
									posts={page.posts}
									previousDay={pages
										.slice(0, index)
										.flat()
										.at(-1)
										?.createdAt.toDateString()}
									display={display}
								/>
							))}
							{feed.hasNextPage && (
								<Button
									variant="ghost"
									className="mx-auto mt-4 flex text-muted-foreground"
									disabled={feed.isFetching}
									onClick={() => void feed.fetchNextPage()}
								>
									Show older posts
								</Button>
							)}
						</div>
					</div>
				</ScrollArea>
				<FeedRail workspace={workspace} channel={channel} entries={entries} />
			</div>
			{postId && (
				<PostView
					key={postId}
					workspace={workspace}
					channel={channel}
					postId={postId}
					preview={entries.find((p) => p.id === postId)}
					onDeleted={() => {
						if (router.state.location.pathname.endsWith(`/posts/${postId}`))
							void navigate({
								...feedLink(workspace.slug, channel?.slug ?? null),
								replace: true,
							});
					}}
				/>
			)}
		</>
	);
}
