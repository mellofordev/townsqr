import { useInfiniteQuery } from "@tanstack/react-query";
import { useLocation } from "@tanstack/react-router";
import { feedOptions } from "@townsqr/client/feed";
import { conversations } from "@townsqr/client/posts";
import type { PostId } from "@townsqr/contract/model";
import type { Conversation } from "@townsqr/contract/posts";
import type { WorkspaceView } from "@townsqr/contract/workspace";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Button } from "#/components/ui/button.tsx";
import { ProgressiveBlur } from "#/components/ui/progressive-blur.tsx";
import { ScrollArea } from "#/components/ui/scroll-area.tsx";
import { CommentComposer } from "#/features/composer/comment-composer.tsx";
import { PostDetail, type Thread } from "#/features/feed/thread.tsx";
import { api } from "#/lib/api.ts";

const unavailableMessage = {
	pending: "Loading post…",
	error: "Could not load this post.",
	success: "This post is no longer available.",
};

export function PostView({
	workspace,
	channel,
	postId,
	preview,
	commentsOnly = false,
}: WorkspaceView & {
	postId: PostId;
	preview?: Conversation;
	commentsOnly?: boolean;
}) {
	const result = useInfiniteQuery(
		feedOptions(api, { workspace, channel, postId }),
	);
	const posts = result.data?.pages[0]?.posts;
	const root = posts ? conversations(posts)[0] : preview;
	const source = workspace.channels.find((item) => item.id === root?.channelId);
	const initialTarget = useLocation({
		select: (location) => location.state.commentOn,
	});
	const [replyId, setReplyId] = useState(
		initialTarget === postId ? undefined : initialTarget,
	);
	const field = useRef<HTMLElement>(null);
	const inlineField = useRef<HTMLElement>(null);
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
		const form = input.closest("form");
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
	}, [renderedId]);
	if (!ready)
		return (
			<div className="m-auto grid justify-items-center gap-4 text-sm text-muted-foreground">
				{unavailableMessage[result.status]}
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
			<ScrollArea
				viewport={
					<section
						ref={scroller}
						aria-label="Post and comments"
						className="ui-post-view"
					/>
				}
			>
				<div className="mx-auto min-h-full w-full max-w-[46rem] px-[clamp(0.25rem,1.5vw,1rem)] pb-8">
					<PostDetail
						entry={root}
						source={source}
						thread={thread}
						commentsOnly={commentsOnly}
					/>
				</div>
			</ScrollArea>
			<div
				ref={footer}
				className="ui-comment-bar absolute inset-x-0 bottom-0 z-20 pt-2 pb-[max(1rem,env(safe-area-inset-bottom))]"
			>
				<ProgressiveBlur className="absolute inset-x-0 -top-14 -z-10 h-20 -scale-y-100" />
				<div className="mx-auto w-full max-w-[46rem] px-[clamp(0.25rem,1.5vw,1rem)]">
					<div className="px-3 sm:px-4">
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
