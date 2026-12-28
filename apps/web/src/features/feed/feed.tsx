import { useInfiniteQuery } from "@tanstack/react-query";
import { useNavigate, useRouter } from "@tanstack/react-router";
import { feedOptions } from "@townsqr/client/feed";
import { conversations } from "@townsqr/client/posts";
import type { PostId } from "@townsqr/contract/model";
import type { Conversation } from "@townsqr/contract/posts";
import type { WorkspaceView } from "@townsqr/contract/workspace";
import { Fragment, type RefObject } from "react";
import {
	ChannelsArt,
	EmptyState,
	PostsArt,
} from "#/components/empty-state.tsx";
import { PlusIcon } from "#/components/icons.tsx";
import { NearViewport } from "#/components/near-viewport.tsx";
import { Button } from "#/components/ui/button.tsx";
import { ScrollArea } from "#/components/ui/scroll-area.tsx";
import { useReadOnView } from "#/features/activity/use-activity.ts";
import { FeedRail } from "#/features/feed/feed-rail.tsx";
import type { FeedDisplay } from "#/features/feed/post.tsx";
import { FeedPost } from "#/features/feed/post.tsx";
import { dayLabel } from "#/features/feed/post-time.tsx";
import { api } from "#/lib/api.ts";
import { feedLink } from "#/lib/links.ts";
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
	// The updated channel list can arrive before a cached feed has refreshed.
	const channels = new Map(workspace.channels.map((item) => [item.id, item]));
	const entries: Conversation[] = [];
	const pages = feed.data?.pages.map((page, index) => {
		const previous = entries.at(-1);
		const shown = conversations(page.posts).filter((entry) =>
			channels.has(entry.channelId),
		);
		entries.push(...shown);
		return {
			key: String(feed.data.pageParams[index] ?? "newest"),
			page,
			previous,
			entries: shown,
		};
	});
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
									illustration={
										workspace.channels.length ? <PostsArt /> : <ChannelsArt />
									}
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
							{pages?.map(({ key, page, previous, entries: shown }) => (
								<NearViewport
									key={key}
									viewport={viewport}
									source={page}
									className="last-of-type:[&>article:last-child]:border-b-0"
								>
									{() =>
										shown.map((entry, index) => (
											<Fragment key={entry.id}>
												{display.groupByDay &&
													entry.createdAt.toDateString() !==
														(
															shown[index - 1] ?? previous
														)?.createdAt.toDateString() && (
														<h2 className="px-3 pt-6 pb-1 text-xs font-medium text-muted-foreground sm:px-4">
															{dayLabel(entry.createdAt)}
														</h2>
													)}
												<FeedPost
													workspace={workspace}
													entry={entry}
													source={
														channel ? undefined : channels.get(entry.channelId)
													}
													display={display}
												/>
											</Fragment>
										))
									}
								</NearViewport>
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
