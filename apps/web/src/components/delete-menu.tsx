import { useMutation } from "@tanstack/react-query";
import { hasErrorCode } from "@townsqr/contract/errors";
import type { Conversation } from "@townsqr/contract/posts";
import type { Channel, Workspace } from "@townsqr/contract/workspace";
import { useRef, useState } from "react";
import { toast } from "sonner";
import {
	DotsThreeIcon,
	NotePencilIcon,
	TrashIcon,
} from "#/components/icons.tsx";
import { PostText } from "#/components/post-text.tsx";
import { Button } from "#/components/ui/button.tsx";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
} from "#/components/ui/dialog.tsx";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from "#/components/ui/dropdown-menu.tsx";
import { api } from "#/lib/api.ts";
import { cn } from "#/lib/utils.ts";

type Target =
	| { kind: "channel"; channel: Channel }
	| { kind: "post" | "comment"; post: Conversation };

function consequence(target: Target) {
	if (target.kind === "channel")
		return "Everyone will lose access. All posts, comments and reactions in this channel will be permanently deleted.";
	const owner = target.post.isAuthor ? "your" : "their";
	if (target.kind === "comment")
		return `This permanently removes ${owner} comment and its reactions. Replies will stay in the conversation.`;
	const count = target.post.commentCount;
	if (!count)
		return `This permanently removes ${owner} post and its reactions.`;
	return `This permanently removes ${owner} post and its ${count === 1 ? "comment" : `${count} comments`} for everyone.`;
}

export function DeleteAction({
	workspace,
	target,
	onEdit,
	onDeleted,
}: {
	workspace: Workspace;
	target: Target;
	onEdit?: () => void;
	onDeleted?: () => void;
}) {
	const [confirming, setConfirming] = useState(false);
	const trigger = useRef<HTMLButtonElement>(null);
	const editing = useRef(false);
	const remove = useMutation({
		onMutate: () => toast.loading(`Deleting ${target.kind}…`),
		onError: (error, _variables, id) => {
			toast.error(
				hasErrorCode(error, "MESSAGE_CONFLICT")
					? "Everyone must leave this Town before you can delete it."
					: `Could not delete this ${target.kind}. Refresh and try again.`,
				{ id },
			);
		},
		mutationFn: async () => {
			const organizationId = workspace.id;
			if (target.kind === "channel") {
				await api.channels.remove({
					organizationId,
					channelId: target.channel.id,
				});
			} else {
				await api.posts.remove({ organizationId, postId: target.post.id });
			}
		},
		onSuccess: (_, _variables, id) => {
			toast.success(
				{
					channel: "Channel deleted.",
					post: "Post deleted.",
					comment: "Comment deleted.",
				}[target.kind],
				{ id },
			);
			setConfirming(false);
			onDeleted?.();
		},
	});
	const channel = target.kind === "channel";
	function confirm() {
		remove.reset();
		setConfirming(true);
	}

	return (
		<>
			{channel ? (
				<Button ref={trigger} variant="destructive" onClick={confirm}>
					<TrashIcon /> Delete channel
				</Button>
			) : (
				<DropdownMenu>
					<DropdownMenuTrigger
						render={
							<Button
								ref={trigger}
								variant="ghost"
								size="icon-sm"
								className={cn(
									"relative z-10 text-muted-foreground [&_svg]:size-4",
									target.kind === "comment" && "size-6",
								)}
								aria-label={
									target.kind === "post" ? "Post actions" : "Comment actions"
								}
							/>
						}
					>
						<DotsThreeIcon weight="bold" />
					</DropdownMenuTrigger>
					<DropdownMenuContent
						align="end"
						className="min-w-40"
						finalFocus={() => !editing.current}
					>
						{onEdit && (
							<DropdownMenuItem
								onClick={() => {
									editing.current = true;
									onEdit();
								}}
							>
								<NotePencilIcon /> Edit {target.kind}
							</DropdownMenuItem>
						)}
						<DropdownMenuItem
							className="text-destructive data-highlighted:bg-destructive/10"
							onClick={confirm}
						>
							<TrashIcon /> Delete {target.kind}
						</DropdownMenuItem>
					</DropdownMenuContent>
				</DropdownMenu>
			)}
			<Dialog
				open={confirming}
				onOpenChange={(open) => {
					if (!remove.isPending) setConfirming(open);
				}}
			>
				<DialogContent
					showCloseButton={false}
					finalFocus={trigger}
					className="gap-4 sm:max-w-sm"
				>
					<DialogHeader>
						<DialogTitle className="leading-snug [overflow-wrap:anywhere]">
							Delete{" "}
							{channel ? `#${target.channel.name}` : `this ${target.kind}`}?
						</DialogTitle>
						<DialogDescription>{consequence(target)}</DialogDescription>
					</DialogHeader>
					{!channel && !target.post.isAuthor && (
						<p className="rounded-lg bg-amber-500/10 px-3 py-2 text-sm text-amber-800 [overflow-wrap:anywhere] dark:text-amber-300">
							You didn’t write this {target.kind}. It was posted by{" "}
							<strong className="font-semibold">
								{target.post.authorName}
							</strong>
							, and you’re deleting it as a workspace {workspace.role}.
						</p>
					)}
					{!channel && target.post.body && (
						<p className="line-clamp-3 rounded-lg bg-muted px-3 py-2 text-sm whitespace-pre-wrap [overflow-wrap:anywhere]">
							<PostText
								inline
								body={target.post.body}
								mentions={target.post.mentions}
							/>
						</p>
					)}
					<div className="flex justify-end gap-2">
						<Button
							variant="outline"
							disabled={remove.isPending}
							onClick={() => setConfirming(false)}
						>
							Cancel
						</Button>
						<Button
							variant="destructive"
							loading={remove.isPending}
							onClick={() => remove.mutate()}
						>
							Delete {target.kind}
						</Button>
					</div>
				</DialogContent>
			</Dialog>
		</>
	);
}
