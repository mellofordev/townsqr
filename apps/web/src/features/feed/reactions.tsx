import { useMutation } from "@tanstack/react-query";
import type { Emoji, Post } from "@townsqr/contract/posts";
import type { Workspace } from "@townsqr/contract/workspace";
import { useState } from "react";
import { toast } from "sonner";
import { Emoji as EmojiGlyph, emojiText } from "#/components/emoji.tsx";
import { SmileyIcon } from "#/components/icons.tsx";
import { Button } from "#/components/ui/button.tsx";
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

export function Reactions(props: ReactionProps) {
	const change = useReaction(props);
	if (!props.entry.reactions.length) return null;
	return (
		<>
			{props.entry.reactions.map((r) => (
				<Button
					type="button"
					key={r.emoji}
					size="xs"
					variant="secondary"
					className={cn(
						"h-6 gap-1 rounded-full bg-foreground/[0.045] px-2 text-xs font-medium tabular-nums text-muted-foreground hover:bg-foreground/[0.08] pointer-coarse:h-8",
						r.mine &&
							"bg-foreground/[0.1] text-foreground hover:bg-foreground/[0.14]",
					)}
					aria-pressed={r.mine}
					disabled={change.isPending}
					onClick={() => change.mutate(r.emoji)}
				>
					<EmojiGlyph value={r.emoji} className="size-4" /> {r.count}
				</Button>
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
