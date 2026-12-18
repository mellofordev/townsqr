import { Popover } from "@base-ui/react/popover";
import { SmileyIcon } from "@phosphor-icons/react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Button } from "#/components/ui/button.tsx";
import {
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from "#/components/ui/tooltip.tsx";
import { setReaction } from "#/lib/feed.ts";
import { type Emoji, reactions } from "#/lib/model.ts";
import type { Post } from "#/lib/posts.ts";
import { workspaceKeys } from "#/lib/query-keys.ts";
import { cn } from "#/lib/utils.ts";
import type { Workspace } from "#/lib/workspace.ts";

type ReactionProps = { entry: Post; workspace: Workspace };

function useReaction({ entry, workspace }: ReactionProps) {
	const client = useQueryClient();
	return useMutation({
		mutationFn: (emoji: Emoji) =>
			setReaction({
				data: {
					organizationId: workspace.id,
					postId: entry.id,
					emoji,
					active: !entry.reactions.some((r) => r.emoji === emoji && r.mine),
				},
			}),
		onSuccess: () =>
			client.invalidateQueries({
				queryKey: workspaceKeys(workspace.user.id, workspace.id).feed,
			}),
	});
}

function ReactionError() {
	return (
		<span role="alert" className="text-xs text-destructive">
			Reaction failed. Try again.
		</span>
	);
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
					{r.emoji} {r.count}
				</Button>
			))}
			{change.isError && <ReactionError />}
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
		<>
			<Popover.Root open={open} onOpenChange={setOpen}>
				{compact ? (
					<Tooltip>
						<TooltipTrigger render={<Popover.Trigger render={button} />}>
							{content}
						</TooltipTrigger>
						<TooltipContent>Add reaction</TooltipContent>
					</Tooltip>
				) : (
					<Popover.Trigger render={button}>{content}</Popover.Trigger>
				)}
				<Popover.Portal>
					<Popover.Positioner side="top" sideOffset={6} className="z-50">
						<Popover.Popup
							aria-label="Reactions"
							className="ui-popup flex origin-(--transform-origin) gap-0.5 rounded-full bg-popover/90 p-1 backdrop-blur-xl backdrop-saturate-150 shadow-(--float)"
						>
							{reactions.map((emoji) => (
								<Button
									key={emoji}
									variant="ghost"
									size="icon"
									className="text-lg aria-pressed:bg-foreground/[0.07]"
									aria-pressed={props.entry.reactions.some(
										(r) => r.emoji === emoji && r.mine,
									)}
									disabled={change.isPending}
									onClick={() => {
										setOpen(false);
										change.mutate(emoji);
									}}
								>
									{emoji}
								</Button>
							))}
						</Popover.Popup>
					</Popover.Positioner>
				</Popover.Portal>
			</Popover.Root>
			{change.isError && <ReactionError />}
		</>
	);
}
