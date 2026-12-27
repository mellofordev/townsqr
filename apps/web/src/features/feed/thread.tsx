import type { Conversation } from "@townsqr/contract/posts";
import type { Channel, Workspace } from "@townsqr/contract/workspace";
import { type ReactElement, type ReactNode, useState } from "react";
import { toast } from "sonner";
import { Avatar } from "#/components/avatar.tsx";
import { DeleteAction } from "#/components/delete-menu.tsx";
import { ChatCircleIcon } from "#/components/icons.tsx";
import { Attachments } from "#/components/media/attachments.tsx";
import { PostText } from "#/components/post-text.tsx";
import { EditCommentForm } from "#/features/composer/edit-comment-form.tsx";
import { EditPostDialog } from "#/features/composer/edit-post-dialog.tsx";
import { ActionBar, ChannelLink, MessageBody } from "#/features/feed/post.tsx";
import { formatTimestamp, PostTime } from "#/features/feed/post-time.tsx";
import { cn } from "#/lib/utils.ts";

export type Thread = {
	workspace: Workspace;
	onReply: (message: Conversation) => void;
	composer: (entry: Conversation) => ReactElement | null;
	onDeleted?: () => void;
};

export function PostDetail({
	entry,
	source,
	thread,
	commentsOnly = false,
}: {
	entry: Conversation;
	source?: Channel;
	thread: Thread;
	commentsOnly?: boolean;
}) {
	const count = entry.commentCount;
	const [editing, setEditing] = useState(false);
	return (
		<article>
			{!commentsOnly && (
				<div className="ui-reveal-host px-3 pt-5 sm:px-4">
					<header className="flex min-w-0 items-center gap-3">
						<Avatar
							name={entry.authorName}
							image={entry.authorImage}
							className="size-10 text-xs"
						/>
						<p className="flex min-w-0 flex-1 items-center gap-1.5 text-[15px]">
							<span className="truncate font-semibold tracking-[-0.01em]">
								{entry.authorName}
							</span>
							{source && (
								<>
									<span className="shrink-0 text-muted-foreground">in</span>
									<span className="min-w-0 truncate font-medium [&_a]:text-foreground/80">
										<ChannelLink channel={source} />
									</span>
								</>
							)}
						</p>
						<span className="shrink-0 text-sm text-muted-foreground tabular-nums">
							<PostTime date={entry.createdAt} editedAt={entry.editedAt} />
						</span>
					</header>
					<MessageBody
						entry={entry}
						workspace={thread.workspace}
						className="mt-4 whitespace-pre-wrap text-[17px] leading-[1.65] [overflow-wrap:anywhere]"
					/>
					{editing && (
						<EditPostDialog
							workspace={thread.workspace}
							post={entry}
							onClosed={() => setEditing(false)}
						/>
					)}
					<Attachments workspaceId={thread.workspace.id} entry={entry} wide />
					<div className="mt-4 flex items-center">
						<ActionBar
							workspace={thread.workspace}
							entry={entry}
							onReply={thread.onReply}
						/>
						{entry.canDelete && (
							<span className="ui-reveal ml-auto -mr-2">
								<DeleteAction
									workspace={thread.workspace}
									target={{ kind: "post", post: entry }}
									onEdit={
										entry.isAuthor && !entry.town
											? () => setEditing(true)
											: undefined
									}
									onDeleted={thread.onDeleted}
								/>
							</span>
						)}
					</div>
					<p className="mt-2 flex items-center gap-1.5 text-sm text-muted-foreground">
						<time
							dateTime={entry.createdAt.toISOString()}
							suppressHydrationWarning
							className="tabular-nums"
						>
							{formatTimestamp(entry.createdAt)}
						</time>
						<span aria-hidden="true">·</span>
						<CopyLink />
					</p>
				</div>
			)}
			<section
				aria-label="Comments"
				className={cn(
					commentsOnly ? "mt-2" : "mt-6 border-t pt-6",
					"mx-3 [--indent:1.5rem] [--trunk:16px] sm:mx-4 sm:[--indent:2.75rem]",
				)}
			>
				<h2 className="mb-5 flex items-center gap-2 text-sm font-medium">
					<ChatCircleIcon className="size-[18px] text-muted-foreground" />
					{count > 0
						? `${count} ${count === 1 ? "comment" : "comments"}`
						: "Comments"}
				</h2>
				{entry.replies.length > 0 ? (
					<div className="space-y-6">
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

function CopyLink() {
	return (
		<button
			type="button"
			className="rounded-sm outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50"
			onClick={() => {
				const url = `${window.location.origin}${window.location.pathname}`;
				void navigator.clipboard.writeText(url).then(
					() => toast.success("Link copied", { id: "copy-link" }),
					() => toast.error("Couldn’t copy the link", { id: "copy-link" }),
				);
			}}
		>
			Copy link
		</button>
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
	const [editing, setEditing] = useState(false);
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
									<PostTime date={entry.createdAt} editedAt={entry.editedAt} />
								</span>
								{entry.canDelete && !editing && (
									<span className="ui-reveal ml-auto">
										<DeleteAction
											workspace={thread.workspace}
											target={{ kind: "comment", post: entry }}
											onEdit={
												entry.isAuthor ? () => setEditing(true) : undefined
											}
										/>
									</span>
								)}
							</header>
							{editing ? (
								<EditCommentForm
									workspace={thread.workspace}
									comment={entry}
									onClose={() => setEditing(false)}
								/>
							) : (
								<PostText
									body={body}
									mentions={entry.mentions}
									className="-mt-1 whitespace-pre-wrap text-[15px] leading-[1.6] [overflow-wrap:anywhere]"
								/>
							)}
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
