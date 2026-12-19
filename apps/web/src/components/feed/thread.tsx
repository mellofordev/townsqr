import type { Conversation } from "@townsqr/contract/posts";
import type { Channel, Workspace } from "@townsqr/contract/workspace";
import type { ReactElement, ReactNode } from "react";
import { Avatar } from "#/components/avatar.tsx";
import { DeleteAction } from "#/components/delete-menu.tsx";
import {
	ActionBar,
	ChannelLink,
	MessageBody,
} from "#/components/feed/post.tsx";
import { formatTimestamp, PostTime } from "#/components/feed/post-time.tsx";
import { Attachments } from "#/components/media/attachments.tsx";
import { PostText } from "#/components/ontology/knowledge.tsx";

export type Thread = {
	workspace: Workspace;
	onReply: (message: Conversation) => void;
	composer: (entry: Conversation) => ReactElement | null;
};

export function PostDetail({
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
							{formatTimestamp(entry.createdAt)}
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

function visibleReplies(entry: Conversation, depth: number): Reply[] {
	if (depth >= maxIndent) return [];
	if (depth + 1 < maxIndent)
		return entry.replies.map((reply) => ({ entry: reply }));
	return entry.replies.flatMap((reply) => [
		{ entry: reply },
		...descendants(reply),
	]);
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
	const replies = visibleReplies(entry, depth);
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
								<PostText linkConcepts body={body} mentions={entry.mentions} />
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
