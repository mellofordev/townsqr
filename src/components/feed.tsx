import { useInfiniteQuery } from "@tanstack/react-query";
import { Link, useLocation, useNavigate } from "@tanstack/react-router";
import { MessageCircle, MessagesSquare, Plus } from "lucide-react";
import { Fragment, type RefObject, useEffect, useRef, useState } from "react";
import { Avatar } from "#/components/avatar.tsx";
import { CommentComposer } from "#/components/composer.tsx";
import { DeleteMenu } from "#/components/delete-menu.tsx";
import { ReactionPicker, Reactions } from "#/components/reactions.tsx";
import { Button } from "#/components/ui/button.tsx";
import {
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from "#/components/ui/tooltip.tsx";
import { type Conversation, conversations, feedOptions } from "#/lib/feed.ts";
import type { PostId } from "#/lib/model.ts";
import { cn } from "#/lib/utils.ts";
import type { Channel, Workspace } from "#/lib/workspace.ts";

declare module "@tanstack/react-router" {
	interface HistoryState {
		fromFeed?: boolean;
		commentOn?: PostId;
	}
}

export type FeedDisplay = {
	groupByDay: boolean;
};

type Scope = { workspace: Workspace; channel: Channel | null };
type FeedProps = Scope & {
	viewport: RefObject<HTMLElement | null>;
	postId?: PostId;
	display: FeedDisplay;
	onNewPost: () => void;
};

function options({ workspace, channel }: Scope, postId?: PostId) {
	return feedOptions({
		organizationId: workspace.id,
		userId: workspace.user.id,
		channelId: channel?.id ?? null,
		postId,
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
	const feed = useInfiniteQuery({
		...options({ workspace, channel }),
		enabled: !postId,
	});
	const entries =
		feed.data?.pages.flatMap((page) => conversations(page.posts)) ?? [];
	const navigate = useNavigate();
	return (
		<>
			<section
				ref={viewport}
				hidden={!!postId}
				aria-label="Feed posts"
				data-scroll-restoration-id="feed"
				className="min-h-0 flex-1 overflow-y-auto overscroll-y-contain"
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
							<MessagesSquare
								className="mb-2 size-8 text-muted-foreground/60"
								strokeWidth={1.5}
							/>
							<h2 className="text-body font-semibold tracking-[-0.01em]">
								{workspace.channels.length ? "No posts yet" : "No channels yet"}
							</h2>
							<p className="text-sm text-muted-foreground">
								{workspace.channels.length
									? "Be the first to share something with the team."
									: workspace.canManageChannels
										? "Use the + beside Channels to create one."
										: "A workspace admin can create a channel."}
							</p>
							{workspace.channels.length > 0 && (
								<Button onClick={onNewPost} className="mt-3 rounded-full px-4">
									<Plus />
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
								source={
									!channel
										? workspace.channels.find(
												(item) => item.id === entry.channelId,
											)
										: undefined
								}
								display={display}
								onReply={(parent) =>
									void navigate({
										to: ".",
										search: { post: entry.id },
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
			</section>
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

function PostView({
	workspace,
	channel,
	postId,
	preview,
}: Scope & { postId: PostId; preview?: Conversation }) {
	const result = useInfiniteQuery(options({ workspace, channel }, postId));
	const posts = result.data?.pages[0]?.posts;
	const root = posts ? conversations(posts)[0] : preview;
	const initialTarget = useLocation({
		select: (location) => location.state.commentOn,
	});
	const [replyId, setReplyId] = useState(initialTarget);
	const field = useRef<HTMLTextAreaElement>(null);
	const thread = useRef<HTMLElement>(null);
	const parent =
		replyId && replyId !== postId ? posts?.find((p) => p.id === replyId) : root;
	const target = parent?.body === null ? undefined : parent;
	const [sentId, setSentId] = useState<PostId>();
	useEffect(() => {
		if (replyId && target?.id === replyId)
			field.current?.focus({ preventScroll: true });
	}, [replyId, target?.id]);
	useEffect(() => {
		if (sentId)
			thread.current
				?.querySelector(`[data-comment="${sentId}"]`)
				?.scrollIntoView({ block: "nearest" });
	}, [sentId]);
	function replyTo(message: Conversation) {
		setReplyId(message.id);
		field.current?.focus({ preventScroll: true });
	}
	if (!root)
		return (
			<div className="m-auto grid justify-items-center gap-4 text-sm text-muted-foreground">
				{result.isPending
					? "Loading post…"
					: result.isError
						? "Could not load this post."
						: "This post is no longer available."}
				{result.isError && (
					<Button variant="outline" onClick={() => void result.refetch()}>
						Try again
					</Button>
				)}
			</div>
		);
	return (
		<>
			<section
				ref={thread}
				aria-label="Post and comments"
				className="ui-post-view min-h-0 flex-1 overflow-y-auto overscroll-y-contain"
			>
				<div className="feed-column min-h-full pb-6">
					<PostDetail
						workspace={workspace}
						entry={root}
						source={workspace.channels.find(
							(item) => item.id === root.channelId,
						)}
						onReply={replyTo}
					/>
				</div>
			</section>
			<div className="feed-column shrink-0 pt-2 pb-[max(1rem,env(safe-area-inset-bottom))]">
				{target ? (
					<CommentComposer
						workspace={workspace}
						root={root}
						parent={target}
						field={field}
						cancel={() => {
							setReplyId(undefined);
							field.current?.focus();
						}}
						onSent={(id) => {
							setReplyId(undefined);
							setSentId(id);
						}}
					/>
				) : result.isPending ? null : root.body === null ? (
					<p className="text-sm text-muted-foreground">
						This post was deleted. You can still reply to a comment.
					</p>
				) : (
					<Button variant="secondary" onClick={() => replyTo(root)}>
						Comment on post
					</Button>
				)}
			</div>
		</>
	);
}

const clock = new Intl.DateTimeFormat("en", {
	hour: "numeric",
	minute: "2-digit",
});
const timestamp = new Intl.DateTimeFormat("en", {
	dateStyle: "medium",
	timeStyle: "short",
});
const monthDay = new Intl.DateTimeFormat("en", {
	month: "short",
	day: "numeric",
});
const fullDate = new Intl.DateTimeFormat("en", { dateStyle: "medium" });
const calendar = new Intl.DateTimeFormat("en", {
	weekday: "long",
	month: "short",
	day: "numeric",
});

function dayLabel(date: Date) {
	const today = new Date();
	if (date.toDateString() === today.toDateString()) return "Today";
	const yesterday = new Date(today);
	yesterday.setDate(today.getDate() - 1);
	if (date.toDateString() === yesterday.toDateString()) return "Yesterday";
	return date.getFullYear() === today.getFullYear()
		? calendar.format(date)
		: date.toLocaleDateString("en", { dateStyle: "long" });
}

function relativeTime(date: Date) {
	const seconds = (Date.now() - date.getTime()) / 1000;
	if (seconds < 60) return "now";
	if (seconds < 3600) return `${Math.floor(seconds / 60)}m`;
	if (seconds < 86400) return `${Math.floor(seconds / 3600)}h`;
	return date.getFullYear() === new Date().getFullYear()
		? monthDay.format(date)
		: fullDate.format(date);
}

function PostTime({
	date,
	timeOnly = false,
}: {
	date: Date;
	timeOnly?: boolean;
}) {
	return (
		<time
			dateTime={date.toISOString()}
			title={timestamp.format(date)}
			suppressHydrationWarning
		>
			{timeOnly ? clock.format(date) : relativeTime(date)}
		</time>
	);
}

type EntryProps = {
	workspace: Workspace;
	entry: Conversation;
	onReply: (parent: Conversation) => void;
};

function ChannelLink({ channel }: { channel: Channel }) {
	return (
		<Link
			to="/channels/$channelId"
			params={{ channelId: channel.slug }}
			className="ui-control relative z-10 min-w-0 truncate rounded-sm text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
		>
			#{channel.name}
		</Link>
	);
}

function ActionBar({ workspace, entry, onReply }: EntryProps) {
	const count = entry.commentCount;
	return (
		<div className="-ml-2 flex flex-wrap items-center gap-1">
			<Tooltip>
				<TooltipTrigger
					render={
						<Button
							variant="ghost"
							size="sm"
							aria-label={`Comment${count ? `, ${count} ${count === 1 ? "comment" : "comments"}` : ""}`}
							className="h-8 gap-1.5 rounded-full px-2 font-normal text-muted-foreground tabular-nums [&_svg]:size-[18px]"
							onClick={() => onReply(entry)}
						/>
					}
				>
					<MessageCircle />
					{count > 0 && count}
				</TooltipTrigger>
				<TooltipContent>Comment</TooltipContent>
			</Tooltip>
			<ReactionPicker
				compact
				entry={entry}
				workspace={workspace}
				className="size-8 rounded-full [&_svg]:size-[18px]"
			/>
			<Reactions entry={entry} workspace={workspace} />
		</div>
	);
}

function FeedPost({
	workspace,
	entry,
	source,
	display,
	onReply,
}: EntryProps & { source?: Channel; display: FeedDisplay }) {
	const deleted = entry.body === null;
	const open = {
		to: ".",
		search: { post: entry.id },
		state: { fromFeed: true },
		resetScroll: false,
	} as const;
	return (
		<article className="ui-reveal-host relative flex gap-3 rounded-2xl px-3 pt-3 pb-2 transition-colors duration-100 hover:bg-foreground/[0.025]">
			{deleted ? (
				<span className="size-10 shrink-0 rounded-full bg-foreground/[0.04]" />
			) : (
				<Avatar name={entry.authorName} className="size-10 text-xs" />
			)}
			<div className="min-w-0 flex-1">
				{deleted ? (
					<p className="flex h-10 items-center gap-3 text-sm text-muted-foreground">
						Post deleted
						<Link
							{...open}
							className="font-medium text-foreground/70 hover:text-foreground"
						>
							View comments
						</Link>
					</p>
				) : (
					<>
						<div>
							<header className="flex min-w-0 items-center gap-1 text-md">
								<h3 className="min-w-0 shrink truncate font-semibold tracking-[-0.01em]">
									{entry.authorName}
								</h3>
								{source && (
									<>
										<span aria-hidden="true" className="text-muted-foreground">
											·
										</span>
										<ChannelLink channel={source} />
									</>
								)}
								<span aria-hidden="true" className="text-muted-foreground">
									·
								</span>
								<span className="shrink-0 text-muted-foreground tabular-nums">
									<PostTime
										date={entry.createdAt}
										timeOnly={display.groupByDay}
									/>
								</span>
								{entry.canDelete && (
									<span className="ui-reveal -my-1 ml-auto">
										<DeleteMenu
											workspace={workspace}
											target={{ kind: "post", post: entry }}
										/>
									</span>
								)}
							</header>
							<Link
								{...open}
								className="mt-0.5 block rounded-sm outline-none before:absolute before:inset-0 before:rounded-2xl focus-visible:before:ring-2 focus-visible:before:ring-ring/50"
							>
								<p className="whitespace-pre-wrap text-body leading-[1.5] [overflow-wrap:anywhere]">
									{entry.body}
								</p>
							</Link>
						</div>
						<div className="relative z-10 mt-1.5 w-fit">
							<ActionBar
								workspace={workspace}
								entry={entry}
								onReply={onReply}
							/>
						</div>
					</>
				)}
			</div>
		</article>
	);
}

function PostDetail({
	workspace,
	entry,
	source,
	onReply,
}: EntryProps & { source?: Channel }) {
	const hasReplies = entry.replies.length > 0;
	return (
		<article>
			{entry.body === null ? (
				<p className="px-3 py-4 text-sm text-muted-foreground">Post deleted</p>
			) : (
				<div className="ui-reveal-host px-3 pt-5 pb-2">
					<header className="flex items-center gap-3">
						<Avatar name={entry.authorName} className="size-10 text-xs" />
						<div className="min-w-0 flex-1">
							<h3 className="truncate text-md font-semibold tracking-[-0.01em]">
								{entry.authorName}
							</h3>
							{source && (
								<p className="flex text-sm">
									<ChannelLink channel={source} />
								</p>
							)}
						</div>
						{entry.canDelete && (
							<span className="ui-reveal">
								<DeleteMenu
									workspace={workspace}
									target={{ kind: "post", post: entry }}
								/>
							</span>
						)}
					</header>
					<p className="mt-3 whitespace-pre-wrap text-[17px] leading-[1.55] [overflow-wrap:anywhere]">
						{entry.body}
					</p>
					<p className="mt-3 mb-2 text-sm text-muted-foreground tabular-nums">
						<time
							dateTime={entry.createdAt.toISOString()}
							suppressHydrationWarning
						>
							{clock.format(entry.createdAt)} ·{" "}
							{fullDate.format(entry.createdAt)}
						</time>
					</p>
					<ActionBar workspace={workspace} entry={entry} onReply={onReply} />
				</div>
			)}
			<div className="mx-1 mt-2 space-y-4 rounded-2xl bg-(--comments) p-4">
				{hasReplies ? (
					entry.replies.map((comment) => (
						<Comment
							key={comment.id}
							workspace={workspace}
							entry={comment}
							onReply={onReply}
							depth={1}
						/>
					))
				) : (
					<p className="py-2 text-sm text-muted-foreground">
						No comments yet. Start the conversation below.
					</p>
				)}
			</div>
		</article>
	);
}

function Comment({
	onReply,
	workspace,
	entry,
	depth,
	parentName,
}: EntryProps & { depth: number; parentName?: string }) {
	return (
		<article data-comment={entry.id}>
			{entry.body === null ? (
				<p className="py-1 text-sm text-muted-foreground">Comment deleted</p>
			) : (
				<div className="ui-reveal-host flex items-start gap-2.5">
					<Avatar name={entry.authorName} className="size-7 text-[10px]" />
					<div className="min-w-0 flex-1">
						<header className="flex min-w-0 items-center gap-1 text-sm">
							<h3 className="min-w-0 shrink truncate font-semibold">
								{entry.authorName}
							</h3>
							{depth > 3 && parentName && (
								<span className="min-w-0 truncate text-muted-foreground">
									to {parentName}
								</span>
							)}
							<span aria-hidden="true" className="text-muted-foreground">
								·
							</span>
							<span className="shrink-0 text-muted-foreground tabular-nums">
								<PostTime date={entry.createdAt} />
							</span>
							{entry.canDelete && (
								<span className="ui-reveal -my-1 ml-auto">
									<DeleteMenu
										workspace={workspace}
										target={{ kind: "comment", post: entry }}
									/>
								</span>
							)}
						</header>
						<p className="whitespace-pre-wrap text-md leading-[1.5] [overflow-wrap:anywhere]">
							{entry.body}
						</p>
						<div className="mt-0.5 -ml-1.5 flex flex-wrap items-center gap-0.5">
							<Button
								variant="ghost"
								size="xs"
								className="rounded-full px-1.5 text-muted-foreground pointer-coarse:h-9"
								onClick={() => onReply(entry)}
							>
								Reply
							</Button>
							<ReactionPicker
								compact
								entry={entry}
								workspace={workspace}
								className="rounded-full"
							/>
							<Reactions entry={entry} workspace={workspace} />
						</div>
					</div>
				</div>
			)}
			{entry.replies.length > 0 && (
				<div className={cn("mt-3 space-y-3", depth < 3 && "ml-[38px]")}>
					{entry.replies.map((item) => (
						<Comment
							key={item.id}
							workspace={workspace}
							entry={item}
							onReply={onReply}
							depth={depth + 1}
							parentName={entry.authorName}
						/>
					))}
				</div>
			)}
		</article>
	);
}
