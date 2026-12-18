import { useInfiniteQuery } from "@tanstack/react-query";
import { useLocation } from "@tanstack/react-router";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { CommentComposer } from "#/components/composer/comment-composer.tsx";
import { PostDetail, type Thread } from "#/components/feed/thread.tsx";
import { Button } from "#/components/ui/button.tsx";
import { ProgressiveBlur } from "#/components/ui/progressive-blur.tsx";
import { conversations } from "#/lib/posts.ts";
import { feedOptions } from "#/store/feed.ts";
import type { PostId } from "#/types/model.ts";
import type { Conversation } from "#/types/posts.ts";
import type { WorkspaceView } from "#/types/workspace.ts";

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
}: WorkspaceView & { postId: PostId; preview?: Conversation }) {
	const result = useInfiniteQuery(feedOptions({ workspace, channel, postId }));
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
