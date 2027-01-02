import { Link } from "@tanstack/react-router";
import type { Conversation, Post } from "@townsqr/contract/posts";
import type { Channel, Workspace } from "@townsqr/contract/workspace";
import { useState } from "react";
import { Avatar } from "#/components/avatar.tsx";
import { ChatCircleIcon, LockSimpleIcon } from "#/components/icons.tsx";
import { Attachments } from "#/components/media/attachments.tsx";
import { PersonLink } from "#/components/person-card.tsx";
import { PostText } from "#/components/post-text.tsx";
import { Button } from "#/components/ui/button.tsx";
import { EditPostDialog } from "#/features/composer/edit-post-dialog.tsx";
import {
	PostActionsButton,
	PostTooltip,
	ReactionButton,
} from "#/features/feed/post-menus.tsx";
import { PostTime } from "#/features/feed/post-time.tsx";
import { Reactions } from "#/features/feed/reactions.tsx";
import { TownMessage } from "#/features/town/live-room.tsx";
import { channelLink, postLink } from "#/lib/links.ts";
import { useWorkspace } from "#/store/workspace.ts";

export type FeedDisplay = {
	groupByDay: boolean;
};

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
			<PostTooltip
				label={label}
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
			</PostTooltip>
			<ReactionButton entry={entry} className="size-8" />
			{entry.reactions.length > 0 && (
				<Reactions entry={entry} workspace={workspace} />
			)}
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
				since={entry.createdAt}
			/>
		);
	return (
		<PostText
			body={entry.body}
			mentions={entry.mentions}
			className={className}
		/>
	);
}

export function FeedPost({
	workspace,
	entry,
	source,
	display,
	onReply,
}: EntryProps & { source?: Channel; display: FeedDisplay }) {
	const [editing, setEditing] = useState(false);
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
		<article className="ui-reveal-host relative border-b border-foreground/[0.06] px-3 py-5 last-of-type:border-b-0 sm:px-4">
			<Link
				{...open}
				aria-label={`Open post by ${entry.authorName}`}
				className="absolute inset-0 rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
			/>
			<header className="flex min-w-0 items-center gap-3">
				<PersonLink
					memberId={entry.authorMemberId}
					decorative
					className="rounded-full"
				>
					<Avatar
						name={entry.authorName}
						image={entry.authorImage}
						agent={entry.authorAgent}
						className="size-10 text-xs"
					/>
				</PersonLink>
				<p className="flex min-w-0 flex-1 items-center gap-1.5 text-[15px]">
					<PersonLink
						memberId={entry.authorMemberId}
						className="truncate font-semibold tracking-[-0.01em]"
					>
						{entry.authorName}
					</PersonLink>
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
					<PostTime
						date={entry.createdAt}
						editedAt={entry.editedAt}
						timeOnly={display.groupByDay}
					/>
				</span>
			</header>
			<MessageBody
				entry={entry}
				workspace={workspace}
				className="mt-3 whitespace-pre-wrap text-[16px] leading-[1.65] [overflow-wrap:anywhere]"
			/>
			<Attachments workspaceId={workspace.id} entry={entry} wide />
			<PostFooter
				workspace={workspace}
				entry={entry}
				onReply={onReply}
				onEdit={() => setEditing(true)}
			/>
			{editing && (
				<EditPostDialog
					workspace={workspace}
					post={entry}
					onClosed={() => setEditing(false)}
				/>
			)}
		</article>
	);
}

function commenters(entry: Conversation) {
	const all: Conversation[] = [];
	const walk = (items: Conversation[]) => {
		for (const item of items) {
			if (item.body !== null) all.push(item);
			walk(item.replies);
		}
	};
	walk(entry.replies);
	all.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
	const people = new Map<string, Conversation>();
	for (const item of all)
		if (!people.has(item.authorName)) people.set(item.authorName, item);
	return [...people.values()].slice(0, 3);
}

function PostFooter({
	workspace,
	entry,
	onReply,
	onEdit,
}: EntryProps & { onEdit: () => void }) {
	const count = entry.commentCount;
	const people = commenters(entry);
	return (
		<footer className="relative z-10 mt-3 -mx-2 flex flex-wrap items-center gap-1">
			<Button
				variant="ghost"
				size="sm"
				aria-label={
					count ? `${count} ${count === 1 ? "comment" : "comments"}` : "Comment"
				}
				className="h-8 gap-2 px-2 font-normal text-muted-foreground hover:text-foreground"
				onClick={() => onReply(entry)}
			>
				{people.length > 0 ? (
					<span className="flex -space-x-1.5">
						{people.map((person) => (
							<Avatar
								key={person.authorName}
								name={person.authorName}
								image={person.authorImage}
								agent={person.authorAgent}
								small
								className="size-5 text-[8px] ring-2 ring-(--feed)"
							/>
						))}
					</span>
				) : (
					<ChatCircleIcon className="size-[18px]" />
				)}
				{count > 0 && (
					<span className="tabular-nums">
						{count} {count === 1 ? "comment" : "comments"}
					</span>
				)}
			</Button>
			<ReactionButton entry={entry} className="size-8 [&_svg]:size-[18px]" />
			{entry.reactions.length > 0 && (
				<Reactions entry={entry} workspace={workspace} />
			)}
			{entry.canDelete && (
				<span className="ui-reveal ml-auto">
					<PostActionsButton
						kind="post"
						post={entry}
						onEdit={entry.isAuthor && !entry.town ? onEdit : undefined}
					/>
				</span>
			)}
		</footer>
	);
}
