import { ChatCircleIcon, LockSimpleIcon } from "@phosphor-icons/react";
import { Link } from "@tanstack/react-router";
import type { Conversation, Post } from "@townsqr/contract/posts";
import type { Channel, Workspace } from "@townsqr/contract/workspace";
import { Avatar } from "#/components/avatar.tsx";
import { DeleteAction } from "#/components/delete-menu.tsx";
import type { FeedDisplay } from "#/components/feed/feed-actions.tsx";
import { PostTime } from "#/components/feed/post-time.tsx";
import { ReactionPicker, Reactions } from "#/components/feed/reactions.tsx";
import { Attachments } from "#/components/media/attachments.tsx";
import { PostText } from "#/components/ontology/knowledge.tsx";
import { TownMessage } from "#/components/town/live-room.tsx";
import { Button } from "#/components/ui/button.tsx";
import {
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from "#/components/ui/tooltip.tsx";
import { channelLink, postLink } from "#/lib/links.ts";
import { useWorkspace } from "#/store/workspace.ts";

type EntryProps = {
	workspace: Workspace;
	entry: Conversation;
	onReply: (parent: Conversation) => void;
};

export function ChannelLink({ channel }: { channel: Channel }) {
	const workspace = useWorkspace();
	return (
		<Link
			{...channelLink(workspace.slug, channel.slug)}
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

export function ActionBar({ workspace, entry, onReply }: EntryProps) {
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

export function MessageBody({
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
			<PostText linkConcepts body={entry.body} mentions={entry.mentions} />
		</p>
	);
}

export function FeedPost({
	workspace,
	entry,
	source,
	display,
	onReply,
}: EntryProps & { source?: Channel; display: FeedDisplay }) {
	const body = entry.body;
	const deleted = body === null;
	const current = source
		? null
		: (workspace.channels.find((item) => item.id === entry.channelId)?.slug ??
			null);
	const open = {
		...postLink(workspace.slug, current, entry.id),
		state: { fromFeed: true },
		resetScroll: false,
	};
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
