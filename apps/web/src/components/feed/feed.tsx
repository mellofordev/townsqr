import { ChatsIcon, PlusIcon } from "@phosphor-icons/react";
import { useInfiniteQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { feedOptions } from "@townsqr/client/feed";
import { conversations } from "@townsqr/client/posts";
import type { PostId } from "@townsqr/contract/model";
import type { WorkspaceView } from "@townsqr/contract/workspace";
import { Fragment, type RefObject } from "react";
import type { FeedDisplay } from "#/components/feed/feed-actions.tsx";
import { FeedPost } from "#/components/feed/post.tsx";
import { dayLabel } from "#/components/feed/post-time.tsx";
import { PostView } from "#/components/feed/post-view.tsx";
import { Button } from "#/components/ui/button.tsx";
import { ScrollArea } from "#/components/ui/scroll-area.tsx";
import { api } from "#/lib/api.ts";
import { postLink } from "#/lib/links.ts";

type FeedProps = WorkspaceView & {
	viewport: RefObject<HTMLElement | null>;
	postId?: PostId;
	display: FeedDisplay;
	onNewPost: () => void;
};

function emptyFeedHint(workspace: WorkspaceView["workspace"]) {
	if (workspace.channels.length)
		return "Be the first to share something with the team.";
	return workspace.canManageWorkspace
		? "Use the + beside Channels to create one."
		: "A workspace admin can create a channel.";
}

export function Feed({
	workspace,
	channel,
	viewport,
	postId,
	display,
	onNewPost,
}: FeedProps) {
	const feed = useInfiniteQuery({
		...feedOptions(api, { workspace, channel }),
		enabled: !postId,
	});
	// The updated channel list can arrive before a cached feed has refreshed.
	const channels = new Map(workspace.channels.map((item) => [item.id, item]));
	const entries =
		feed.data?.pages.flatMap((page) =>
			conversations(page.posts).filter((entry) =>
				channels.has(entry.channelId),
			),
		) ?? [];
	const navigate = useNavigate();
	return (
		<>
			<ScrollArea
				hidden={!!postId}
				viewport={
					<section
						ref={viewport}
						aria-label="Feed posts"
						data-scroll-restoration-id="feed"
					/>
				}
			>
				<div className="feed-column flex min-h-full flex-col gap-1 pt-3 pb-10 sm:pt-5">
					{feed.isPending && (
						<output className="py-10 text-center text-sm text-muted-foreground">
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
						<div className="grid flex-1 content-center justify-items-center gap-1.5 px-6 py-16 text-center">
							<ChatsIcon
								className="mb-2 size-8 text-muted-foreground/60"
								weight="light"
							/>
							<h2 className="text-body font-semibold tracking-[-0.01em]">
								{workspace.channels.length ? "No posts yet" : "No channels yet"}
							</h2>
							<p className="text-sm text-muted-foreground">
								{emptyFeedHint(workspace)}
							</p>
							{workspace.channels.length > 0 && (
								<Button onClick={onNewPost} className="mt-3">
									<PlusIcon />
									Create first post
								</Button>
							)}
						</div>
					)}
					{entries.map((entry, index) => (
						<Fragment key={entry.id}>
							{display.groupByDay &&
								entry.createdAt.toDateString() !==
									entries[index - 1]?.createdAt.toDateString() && (
									<h2 className="px-3 pt-5 pb-1 text-xs font-medium text-muted-foreground">
										{dayLabel(entry.createdAt)}
									</h2>
								)}
							<FeedPost
								workspace={workspace}
								entry={entry}
								source={channel ? undefined : channels.get(entry.channelId)}
								display={display}
								onReply={(parent) =>
									void navigate({
										...postLink(
											workspace.slug,
											channel?.slug ?? null,
											entry.id,
										),
										state: { fromFeed: true, commentOn: parent.id },
										resetScroll: false,
									})
								}
							/>
						</Fragment>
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
			</ScrollArea>
			{postId && (
				<PostView
					key={postId}
					workspace={workspace}
					channel={channel}
					postId={postId}
					preview={entries.find((p) => p.id === postId)}
				/>
			)}
		</>
	);
}
