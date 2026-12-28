import { useMutation, useQuery } from "@tanstack/react-query";
import { reactorOptions } from "@townsqr/client/feed";
import { shortcode } from "@townsqr/contract/emoji";
import type { Emoji, Post } from "@townsqr/contract/posts";
import type { Workspace } from "@townsqr/contract/workspace";
import { useState } from "react";
import { toast } from "sonner";
import { Avatar } from "#/components/avatar.tsx";
import { Emoji as EmojiGlyph, emojiText } from "#/components/emoji.tsx";
import { SmileyIcon } from "#/components/icons.tsx";
import { Button } from "#/components/ui/button.tsx";
import {
	HoverCard,
	HoverCardContent,
	HoverCardTrigger,
} from "#/components/ui/hover-card.tsx";
import {
	Popover,
	PopoverContent,
	PopoverTrigger,
} from "#/components/ui/popover.tsx";
import {
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from "#/components/ui/tooltip.tsx";
import { EmojiPicker } from "#/features/emoji/emoji-picker.tsx";
import { api } from "#/lib/api.ts";
import { cn } from "#/lib/utils.ts";

type ReactionProps = { entry: Post; workspace: Workspace };

function useReaction({ entry, workspace }: ReactionProps) {
	return useMutation({
		mutationFn: (emoji: Emoji) =>
			api.posts.react({
				organizationId: workspace.id,
				postId: entry.id,
				emoji,
				active: !entry.reactions.some((r) => r.emoji === emoji && r.mine),
			}),
		onError: () => {
			toast.error("Reaction failed. Try again.", { id: "reaction" });
		},
	});
}

const visibleRows = 6;

function Reactors({
	entry,
	workspace,
	reaction: { emoji, count },
}: ReactionProps & { reaction: Post["reactions"][number] }) {
	const { data, isError } = useQuery(
		reactorOptions(api, workspace, entry.id, emoji),
	);
	if (isError)
		return (
			<p className="px-1 text-muted-foreground">Could not load reactions.</p>
		);
	const more = data ? count - data.length : 0;
	return (
		<>
			{shortcode(emoji) !== null && (
				<p className="px-1 pb-1 text-xs text-muted-foreground">{emoji}</p>
			)}
			<ul
				aria-busy={!data}
				className="max-h-60 overflow-y-auto overscroll-contain"
			>
				{data
					? data.map((person) => (
							<li
								key={person.memberId}
								className="flex h-8 items-center gap-2 px-1"
							>
								<Avatar small name={person.name} image={person.image} />
								<span className="truncate">
									{person.memberId === workspace.user.memberId
										? "You"
										: person.name}
								</span>
							</li>
						))
					: Array.from({ length: Math.min(count, visibleRows) }, (_, row) => (
							<li
								// biome-ignore lint/suspicious/noArrayIndexKey: identical placeholders
								key={row}
								className="flex h-8 items-center gap-2 px-1"
							>
								<span className="size-6 rounded-full bg-foreground/[0.07]" />
								<span className="h-2.5 w-20 rounded-full bg-foreground/[0.07]" />
							</li>
						))}
			</ul>
			{more > 0 && (
				<p className="px-1 pt-1 text-xs text-muted-foreground">
					{data?.length ? `and ${more} more` : `${more} no longer here`}
				</p>
			)}
		</>
	);
}

export function Reactions(props: ReactionProps) {
	const change = useReaction(props);
	if (!props.entry.reactions.length) return null;
	return (
		<>
			{props.entry.reactions.map((r) => (
				<HoverCard key={r.emoji}>
					<HoverCardTrigger
						render={
							<Button
								type="button"
								size="xs"
								variant="secondary"
								className={cn(
									"h-6 gap-1 rounded-full bg-foreground/[0.045] px-2 text-xs font-medium tabular-nums text-muted-foreground hover:bg-foreground/[0.08] pointer-coarse:h-8",
									r.mine &&
										"bg-foreground/[0.1] text-foreground hover:bg-foreground/[0.14]",
								)}
								aria-pressed={r.mine}
								focusableWhenDisabled
								disabled={change.isPending}
								onClick={() => change.mutate(r.emoji)}
							/>
						}
					>
						<EmojiGlyph
							value={r.emoji}
							className="pointer-events-none size-4"
						/>{" "}
						{r.count}
					</HoverCardTrigger>
					<HoverCardContent className="w-52">
						<Reactors {...props} reaction={r} />
					</HoverCardContent>
				</HoverCard>
			))}
		</>
	);
}

export function ReactionPicker({
	compact = false,
	className,
	...props
}: ReactionProps & { compact?: boolean; className?: string }) {
	const [open, setOpen] = useState(false);
	const change = useReaction(props);
	const button = (
		<Button
			variant="ghost"
			size={compact ? "icon-xs" : "sm"}
			aria-label={compact ? "Add reaction" : undefined}
			className={cn("text-muted-foreground", className)}
		/>
	);
	const content = (
		<>
			<SmileyIcon className={compact ? "size-4.5" : undefined} />
			{!compact && "React"}
		</>
	);
	return (
		<Popover open={open} onOpenChange={setOpen}>
			{compact ? (
				<Tooltip>
					<TooltipTrigger render={<PopoverTrigger render={button} />}>
						{content}
					</TooltipTrigger>
					<TooltipContent>Add reaction</TooltipContent>
				</Tooltip>
			) : (
				<PopoverTrigger render={button}>{content}</PopoverTrigger>
			)}
			<PopoverContent side="top" aria-label="Reactions" className="ui-popup">
				<EmojiPicker
					onPick={(pick) => {
						if (pick.kind === "icon") return;
						setOpen(false);
						change.mutate(
							pick.kind === "emoji" ? emojiText(pick.id) : `:${pick.name}:`,
						);
					}}
				/>
			</PopoverContent>
		</Popover>
	);
}
