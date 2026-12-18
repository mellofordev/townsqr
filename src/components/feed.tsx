import {
	ChatCircleIcon,
	ChatsIcon,
	LockSimpleIcon,
	PlusIcon,
} from "@phosphor-icons/react";
import { useInfiniteQuery } from "@tanstack/react-query";
import { Link, useLocation, useNavigate } from "@tanstack/react-router";
import {
	Fragment,
	type ReactElement,
	type ReactNode,
	type RefObject,
	useEffect,
	useLayoutEffect,
	useRef,
	useState,
} from "react";
import { Attachments } from "#/components/attachments.tsx";
import { Avatar } from "#/components/avatar.tsx";
import { CommentComposer } from "#/components/composer.tsx";
import { DeleteAction } from "#/components/delete-menu.tsx";
import { PostText } from "#/components/knowledge.tsx";
import { TownMessage } from "#/components/live-room.tsx";
import { ReactionPicker, Reactions } from "#/components/reactions.tsx";
import { Button } from "#/components/ui/button.tsx";
import { ProgressiveBlur } from "#/components/ui/progressive-blur.tsx";
import {
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from "#/components/ui/tooltip.tsx";
import { conversations } from "#/lib/posts.ts";
import { feedOptions } from "#/store/feed.ts";
import type { PostId } from "#/types/model.ts";
import type { Conversation, Post } from "#/types/posts.ts";
import type { Channel, Workspace, WorkspaceView } from "#/types/workspace.ts";

declare module "@tanstack/react-router" {
	interface HistoryState {
		fromFeed?: boolean;
		commentOn?: PostId;
	}
}

export type FeedDisplay = {
	groupByDay: boolean;
};

type FeedProps = WorkspaceView & {
	viewport: RefObject<HTMLElement | null>;
	postId?: PostId;
	display: FeedDisplay;
	onNewPost: () => void;
};

function options({ workspace, channel }: WorkspaceView, postId?: PostId) {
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
			<section
				ref={viewport}
				hidden={!!postId}
				aria-label="Feed posts"
				data-scroll-restoration-id="feed"
				className="ui-scroller min-h-0 flex-1 overflow-y-auto overscroll-y-contain"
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
								{workspace.channels.length
									? "Be the first to share something with the team."
									: workspace.canManageWorkspace
										? "Use the + beside Channels to create one."
										: "A workspace admin can create a channel."}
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
}: WorkspaceView & { postId: PostId; preview?: Conversation }) {
	const result = useInfiniteQuery(options({ workspace, channel }, postId));
	const posts = result.data?.pages[0]?.posts;
	const root = posts ? conversations(posts)[0] : preview;
	const source = workspace.channels.find((item) => item.id === root?.channelId);
	const initialTarget = useLocation({
		select: (location) => location.state.commentOn,
	});
	const [replyId, setReplyId] = useState(
		initialTarget === postId ? undefined : initialTarget,
	);
	const field = useRef<HTMLTextAreaElement>(null);
	const inlineField = useRef<HTMLTextAreaElement>(null);
	const scroller = useRef<HTMLElement>(null);
	const [sentId, setSentId] = useState<PostId>();
	const ready = !!root && !!source;
	const footer = useRef<HTMLDivElement>(null);
	useLayoutEffect(() => {
		const bar = footer.current;
		const view = scroller.current;
		if (!ready || !bar || !view) return;
		const resize = () => {
			const atEnd =
				view.scrollTop > 0 &&
				view.scrollHeight - view.clientHeight - view.scrollTop < 2;
			view.style.setProperty("--reply-height", `${bar.offsetHeight}px`);
			if (atEnd) view.scrollTop = view.scrollHeight;
		};
		resize();
		const observer = new ResizeObserver(resize);
		observer.observe(bar);
		return () => observer.disconnect();
	}, [ready]);
	const hash = useLocation({ select: (location) => location.hash });
	useEffect(() => {
		if (ready && /^comment-\d+$/.test(hash))
			document.getElementById(hash)?.scrollIntoView({ block: "center" });
	}, [ready, hash]);
	const target = replyId ? posts?.find((p) => p.id === replyId) : undefined;
	useEffect(() => {
		if (ready && initialTarget === postId)
			field.current?.focus({ preventScroll: true });
	}, [ready, initialTarget, postId]);
	useEffect(() => {
		if (!target?.id || !inlineField.current) return;
		const input = inlineField.current;
		input.focus({ preventScroll: true });
		const form = input.form;
		if (!form) return;
		const observer = new ResizeObserver(() => {
			if (form.contains(document.activeElement))
				form.scrollIntoView({ block: "nearest" });
		});
		observer.observe(form);
		return () => observer.disconnect();
	}, [target?.id]);
	const renderedId = sentId && posts?.find((p) => p.id === sentId)?.id;
	useEffect(() => {
		const view = scroller.current;
		if (!renderedId || !view) return;
		const sent = view.querySelector(`[data-comment="${renderedId}"]`);
		if (!sent) return;
		sent.scrollIntoView({ block: "nearest" });
		// A single preview takes its natural size once the browser decodes it.
		// Keep the new reply visible unless the reader has scrolled away.
		const media = sent.querySelector("img, video");
		if (!media) return;
		const event = media instanceof HTMLVideoElement ? "loadedmetadata" : "load";
		const reveal = () => {
			const top = sent.getBoundingClientRect().top;
			const viewport = view.getBoundingClientRect();
			if (top >= viewport.top && top < viewport.bottom)
				sent.scrollIntoView({ block: "nearest" });
		};
		media.addEventListener(event, reveal, { once: true });
		return () => media.removeEventListener(event, reveal);
	}, [renderedId]);
	if (!ready)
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
	const thread: Thread = {
		workspace,
		onReply: (message) => {
			if (message.id === root.id) {
				setReplyId(undefined);
				field.current?.focus({ preventScroll: true });
			} else
				setReplyId((current) =>
					current === message.id ? undefined : message.id,
				);
		},
		composer: (entry) =>
			entry.id === replyId ? (
				<CommentComposer
					inline
					workspace={workspace}
					root={root}
					parent={entry}
					field={inlineField}
					cancel={() => setReplyId(undefined)}
					onSent={(id) => {
						setReplyId(undefined);
						setSentId(id);
					}}
				/>
			) : null,
	};
	return (
		<>
			<section
				ref={scroller}
				aria-label="Post and comments"
				className="ui-post-view ui-scroller min-h-0 flex-1 overflow-y-auto overscroll-y-contain"
			>
				<div className="feed-column min-h-full pb-8">
					<PostDetail entry={root} source={source} thread={thread} />
				</div>
			</section>
			<div
				ref={footer}
				className="ui-comment-bar absolute inset-x-0 bottom-0 z-20 pt-2 pb-[max(1rem,env(safe-area-inset-bottom))]"
			>
				<ProgressiveBlur className="absolute inset-x-0 -top-14 -z-10 h-20 -scale-y-100" />
				<div className="feed-column">
					<div className="px-3">
						{root.body === null ? (
							<p className="text-sm text-muted-foreground">
								This post was deleted. You can still reply to a comment.
							</p>
						) : (
							<CommentComposer
								workspace={workspace}
								root={root}
								parent={root}
								field={field}
								cancel={() => field.current?.blur()}
								onSent={setSentId}
							/>
						)}
					</div>
				</div>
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
			to="/channels/$channelSlug"
			params={{ channelSlug: channel.slug }}
			className="ui-control relative z-10 min-w-0 truncate rounded-sm text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
		>
			{channel.restricted ? (
				<>
					<LockSimpleIcon className="mr-1 inline size-3.5 align-[-2px]" />
					<span className="sr-only">Restricted channel </span>
				</>
			) : (
				"#"
			)}
			{channel.name}
		</Link>
	);
}

function ActionBar({ workspace, entry, onReply }: EntryProps) {
	const count = entry.commentCount;
	const reply = entry.parentId !== null;
	const label = reply ? "Reply" : "Comment";
	const unit = reply ? ["reply", "replies"] : ["comment", "comments"];
	return (
		<div className="-ml-2 flex flex-wrap items-center gap-1">
			<Tooltip>
				<TooltipTrigger
					render={
						<Button
							variant="ghost"
							size="sm"
							aria-label={`${label}${count ? `, ${count} ${count === 1 ? unit[0] : unit[1]}` : ""}`}
							className="h-8 gap-1.5 px-2 font-normal text-muted-foreground tabular-nums"
							onClick={() => onReply(entry)}
						/>
					}
				>
					<ChatCircleIcon className="size-4.5" />
					{count > 0 && count}
				</TooltipTrigger>
				<TooltipContent>{label}</TooltipContent>
			</Tooltip>
			<ReactionPicker
				compact
				entry={entry}
				workspace={workspace}
				className="size-8"
			/>
			<Reactions entry={entry} workspace={workspace} />
		</div>
	);
}

function MessageBody({
	workspace,
	entry,
	className,
}: {
	workspace: Workspace;
	entry: Post;
	className: string;
}) {
	if (entry.body === null) return null;
	if (entry.town)
		return (
			<TownMessage
				workspace={workspace}
				channelId={entry.channelId}
				postId={entry.id}
				town={entry.town}
			/>
		);
	return (
		<p className={className}>
			<PostText
				workspace={workspace}
				body={entry.body}
				mentions={entry.mentions}
			/>
		</p>
	);
}

function FeedPost({
	workspace,
	entry,
	source,
	display,
	onReply,
}: EntryProps & { source?: Channel; display: FeedDisplay }) {
	const body = entry.body;
	const deleted = body === null;
	const open = {
		to: ".",
		search: { post: entry.id },
		state: { fromFeed: true },
		resetScroll: false,
	} as const;
	return (
		<article className="ui-reveal-host relative flex gap-3 rounded-xl px-3 pt-3 pb-2 transition-colors duration-100 hover:bg-foreground/[0.025]">
			{deleted ? (
				<span className="size-10 shrink-0 rounded-full bg-foreground/[0.04]" />
			) : (
				<Avatar
					name={entry.authorName}
					image={entry.authorImage}
					className="size-10 text-xs"
				/>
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
									<span className="ui-reveal relative z-10 -my-1 ml-auto">
										<DeleteAction
											workspace={workspace}
											target={{ kind: "post", post: entry }}
										/>
									</span>
								)}
							</header>
							<Link
								{...open}
								aria-label={`Open post by ${entry.authorName}`}
								className="absolute inset-0 rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
							/>
							<MessageBody
								entry={entry}
								workspace={workspace}
								className="mt-0.5 whitespace-pre-wrap text-body leading-[1.5] [overflow-wrap:anywhere]"
							/>
							<Attachments workspaceId={workspace.id} entry={entry} />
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

type Thread = {
	workspace: Workspace;
	onReply: (message: Conversation) => void;
	composer: (entry: Conversation) => ReactElement | null;
};

function PostDetail({
	entry,
	source,
	thread,
}: {
	entry: Conversation;
	source?: Channel;
	thread: Thread;
}) {
	const count = entry.commentCount;
	return (
		<article>
			{entry.body === null ? (
				<p className="px-3 pt-5 text-sm text-muted-foreground">Post deleted</p>
			) : (
				<div className="ui-reveal-host px-3 pt-5">
					<header className="flex items-center gap-3">
						<Avatar
							name={entry.authorName}
							image={entry.authorImage}
							className="size-10 text-xs"
						/>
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
								<DeleteAction
									workspace={thread.workspace}
									target={{ kind: "post", post: entry }}
								/>
							</span>
						)}
					</header>
					<MessageBody
						entry={entry}
						workspace={thread.workspace}
						className="mt-3 whitespace-pre-wrap text-[17px] leading-[1.55] [overflow-wrap:anywhere]"
					/>
					<Attachments workspaceId={thread.workspace.id} entry={entry} />
					<p className="mt-3 mb-2 text-sm text-muted-foreground tabular-nums">
						<time
							dateTime={entry.createdAt.toISOString()}
							suppressHydrationWarning
						>
							{clock.format(entry.createdAt)} ·{" "}
							{fullDate.format(entry.createdAt)}
						</time>
					</p>
					<ActionBar
						workspace={thread.workspace}
						entry={entry}
						onReply={thread.onReply}
					/>
				</div>
			)}
			<section
				aria-label="Comments"
				className="mt-6 px-3 [--indent:1.5rem] [--trunk:16px] sm:[--indent:2.75rem]"
			>
				{count > 0 && (
					<h2 className="mb-4 text-xs font-medium text-muted-foreground">
						{count} {count === 1 ? "comment" : "comments"}
					</h2>
				)}
				{entry.replies.length > 0 ? (
					<div className="space-y-5">
						{entry.replies.map((comment) => (
							<Comment
								key={comment.id}
								entry={comment}
								depth={1}
								thread={thread}
							/>
						))}
					</div>
				) : (
					<p className="text-sm text-muted-foreground">
						No comments yet. Start the conversation below.
					</p>
				)}
			</section>
		</article>
	);
}

const maxIndent = 5;

type Reply = { entry: Conversation; parentName?: string };

function descendants(entry: Conversation): Reply[] {
	return entry.replies.flatMap((reply) => [
		{ entry: reply, parentName: entry.authorName },
		...descendants(reply),
	]);
}

function Branch({
	last,
	reach = "h-8",
	children,
}: {
	last: boolean;
	reach?: string;
	children: ReactNode;
}) {
	return (
		<div className="relative pt-4 pl-(--indent)">
			{!last && (
				<span
					aria-hidden="true"
					className="absolute inset-y-0 left-[calc(var(--trunk)-0.5px)] w-px bg-(--thread)"
				/>
			)}
			<span
				aria-hidden="true"
				className={`absolute top-0 left-[calc(var(--trunk)-0.5px)] w-[calc(var(--indent)-var(--trunk)-4px)] rounded-bl-[10px] border-b border-l border-(--thread) ${reach}`}
			/>
			{children}
		</div>
	);
}

function Comment({
	entry,
	depth,
	parentName,
	thread,
}: {
	entry: Conversation;
	depth: number;
	parentName?: string;
	thread: Thread;
}) {
	const body = entry.body;
	const deleted = body === null;
	const composer = deleted ? null : thread.composer(entry);
	const replies: Reply[] =
		depth >= maxIndent
			? []
			: depth + 1 < maxIndent
				? entry.replies.map((reply) => ({ entry: reply }))
				: entry.replies.flatMap((reply) => [
						{ entry: reply },
						...descendants(reply),
					]);
	const branches = (composer ? 1 : 0) + replies.length;
	return (
		<article
			id={`comment-${entry.id}`}
			className="scroll-mt-16"
			data-comment={entry.id}
		>
			<div className="flex gap-3 max-sm:gap-2.5">
				<div className="flex w-8 shrink-0 flex-col items-center">
					{deleted ? (
						<span className="size-8 rounded-full bg-foreground/[0.04]" />
					) : (
						<Avatar
							name={entry.authorName}
							image={entry.authorImage}
							className="size-8 text-[11px]"
						/>
					)}
					{branches > 0 && (
						<span
							aria-hidden="true"
							className="mt-1 w-px flex-1 bg-(--thread)"
						/>
					)}
				</div>
				<div className="min-w-0 flex-1">
					{deleted ? (
						<p className="flex h-8 items-center text-sm text-muted-foreground">
							Comment deleted
						</p>
					) : (
						<div className="ui-reveal-host">
							<header className="flex min-h-8 min-w-0 items-center gap-1 text-md">
								<h3 className="min-w-0 shrink truncate font-semibold tracking-[-0.01em]">
									{entry.authorName}
								</h3>
								{parentName && (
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
									<span className="ui-reveal ml-auto">
										<DeleteAction
											workspace={thread.workspace}
											target={{ kind: "comment", post: entry }}
										/>
									</span>
								)}
							</header>
							<p className="-mt-1 whitespace-pre-wrap text-body leading-[1.5] [overflow-wrap:anywhere]">
								<PostText
									workspace={thread.workspace}
									body={body}
									mentions={entry.mentions}
								/>
							</p>
							<Attachments workspaceId={thread.workspace.id} entry={entry} />
							<div className="mt-1">
								<ActionBar
									workspace={thread.workspace}
									entry={entry}
									onReply={thread.onReply}
								/>
							</div>
						</div>
					)}
				</div>
			</div>
			{composer && (
				<Branch last={replies.length === 0} reach="h-[39px]">
					{composer}
				</Branch>
			)}
			{replies.map((reply, index) => (
				<Branch key={reply.entry.id} last={index === replies.length - 1}>
					<Comment
						entry={reply.entry}
						depth={depth + 1}
						parentName={reply.parentName}
						thread={thread}
					/>
				</Branch>
			))}
		</article>
	);
}
