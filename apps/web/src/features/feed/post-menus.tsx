import type { Conversation, Post } from "@townsqr/contract/posts";
import { type ReactElement, type ReactNode, useRef, useState } from "react";
import { DeleteDialog } from "#/components/delete-dialog.tsx";
import { emojiText } from "#/components/emoji.tsx";
import {
	DotsThreeIcon,
	NotePencilIcon,
	SmileyIcon,
	TrashIcon,
} from "#/components/icons.tsx";
import { Button } from "#/components/ui/button.tsx";
import {
	createDropdownMenuHandle,
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from "#/components/ui/dropdown-menu.tsx";
import {
	createPopoverHandle,
	Popover,
	PopoverContent,
	PopoverTrigger,
} from "#/components/ui/popover.tsx";
import {
	createTooltipHandle,
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from "#/components/ui/tooltip.tsx";
import { EmojiPicker } from "#/features/emoji/emoji-picker.tsx";
import { ReactorsCard, useReaction } from "#/features/feed/reactions.tsx";
import { cn } from "#/lib/utils.ts";
import { useWorkspace } from "#/store/workspace.ts";

type PostActions = {
	kind: "post" | "comment";
	post: Conversation;
	onEdit?: () => void;
	onDeleted?: () => void;
};

const tooltip = createTooltipHandle<string>();
const reactionPicker = createPopoverHandle<Post>();
const actionsMenu = createDropdownMenuHandle<PostActions>();

export function PostTooltip({
	label,
	render,
	children,
}: {
	label: string;
	render: ReactElement;
	children: ReactNode;
}) {
	return (
		<TooltipTrigger handle={tooltip} payload={label} render={render}>
			{children}
		</TooltipTrigger>
	);
}

export function ReactionButton({
	entry,
	className,
}: {
	entry: Post;
	className?: string;
}) {
	return (
		<PostTooltip
			label="Add reaction"
			render={
				<PopoverTrigger
					handle={reactionPicker}
					payload={entry}
					render={
						<Button
							variant="ghost"
							size="icon-xs"
							aria-label="Add reaction"
							className={cn("text-muted-foreground", className)}
						/>
					}
				/>
			}
		>
			<SmileyIcon className="size-4.5" />
		</PostTooltip>
	);
}

export function PostActionsButton(actions: PostActions) {
	return (
		<DropdownMenuTrigger
			handle={actionsMenu}
			payload={actions}
			render={
				<Button
					variant="ghost"
					size="icon-sm"
					className={cn(
						"relative z-10 text-muted-foreground [&_svg]:size-4",
						actions.kind === "comment" && "size-6",
					)}
					aria-label={
						actions.kind === "post" ? "Post actions" : "Comment actions"
					}
				/>
			}
		>
			<DotsThreeIcon weight="bold" />
		</DropdownMenuTrigger>
	);
}

function PostEmojiPicker({ entry }: { entry: Post }) {
	const workspace = useWorkspace();
	const change = useReaction({ entry, workspace });
	return (
		<EmojiPicker
			onPick={(pick) => {
				if (pick.kind === "icon") return;
				reactionPicker.close();
				change.mutate(
					pick.kind === "emoji" ? emojiText(pick.id) : `:${pick.name}:`,
				);
			}}
		/>
	);
}

function PostActionsMenu() {
	const workspace = useWorkspace();
	const trigger = useRef<HTMLElement | null>(null);
	const editing = useRef(false);
	const [deletion, setDeletion] = useState<PostActions>();
	const [confirming, setConfirming] = useState(false);
	return (
		<>
			<DropdownMenu
				handle={actionsMenu}
				onOpenChange={(open, { trigger: button }) => {
					if (!open) return;
					editing.current = false;
					trigger.current = button instanceof HTMLElement ? button : null;
				}}
			>
				{({ payload: actions }) =>
					actions && (
						<DropdownMenuContent
							align="end"
							className="min-w-40"
							finalFocus={() => !editing.current}
						>
							{actions.onEdit && (
								<DropdownMenuItem
									onClick={() => {
										editing.current = true;
										actions.onEdit?.();
									}}
								>
									<NotePencilIcon /> Edit {actions.kind}
								</DropdownMenuItem>
							)}
							<DropdownMenuItem
								className="text-destructive data-highlighted:bg-destructive/10"
								onClick={() => {
									setDeletion(actions);
									setConfirming(true);
								}}
							>
								<TrashIcon /> Delete {actions.kind}
							</DropdownMenuItem>
						</DropdownMenuContent>
					)
				}
			</DropdownMenu>
			{deletion && (
				<DeleteDialog
					key={deletion.post.id}
					workspace={workspace}
					target={deletion}
					open={confirming}
					onOpenChange={setConfirming}
					finalFocus={trigger}
					onDeleted={deletion.onDeleted}
				/>
			)}
		</>
	);
}

// Mounted once per workspace. Every post and comment opens these same popups.
export function PostMenus() {
	const workspace = useWorkspace();
	return (
		<>
			<ReactorsCard workspace={workspace} />
			<PostActionsMenu />
			<Popover handle={reactionPicker}>
				{({ payload: entry }) =>
					entry && (
						<PopoverContent
							side="top"
							aria-label="Reactions"
							className="ui-popup"
						>
							<PostEmojiPicker entry={entry} />
						</PopoverContent>
					)
				}
			</Popover>
			<Tooltip handle={tooltip}>
				{({ payload: label }) => <TooltipContent>{label}</TooltipContent>}
			</Tooltip>
		</>
	);
}
