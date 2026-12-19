import { DotsThreeIcon, TrashIcon } from "@phosphor-icons/react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { toast } from "sonner";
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
import { deleteChannel } from "#/functions/channels.ts";
import { deletePost } from "#/functions/feed.ts";
import { cn } from "#/lib/utils.ts";
import { invalidatePosts } from "#/store/query-keys.ts";
import { invalidateWorkspace } from "#/store/workspace.ts";
import type { Post } from "#/types/posts.ts";
import type { Channel, Workspace } from "#/types/workspace.ts";

type Target =
	| { kind: "channel"; channel: Channel }
	| { kind: "post" | "comment"; post: Post };

export function DeleteAction({
	workspace,
	target,
}: {
	workspace: Workspace;
	target: Target;
}) {
	const [confirming, setConfirming] = useState(false);
	const trigger = useRef<HTMLButtonElement>(null);
	const client = useQueryClient();
	const remove = useMutation({
		onMutate: () => toast.loading(`Deleting ${target.kind}…`),
		onError: (_, _variables, id) => {
			toast.error(
				`Could not delete this ${target.kind}. Refresh and try again.`,
				{ id },
			);
		},
		mutationFn: async () => {
			const organizationId = workspace.id;
			if (target.kind === "channel") {
				await deleteChannel({
					data: { organizationId, channelId: target.channel.id },
				});
			} else {
				await deletePost({ data: { organizationId, postId: target.post.id } });
			}
		},
		onSuccess: async (_, _variables, id) => {
			toast.success(
				{
					channel: "Channel deleted.",
					post: "Post deleted.",
					comment: "Comment deleted.",
				}[target.kind],
				{ id },
			);
			setConfirming(false);
			await Promise.all([
				invalidatePosts(client, workspace.user.id, workspace.id),
				target.kind === "channel" && invalidateWorkspace(client, workspace),
			]);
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
					<DropdownMenuContent align="end" className="min-w-40">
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
						<DialogDescription>
							{channel
								? "Everyone will lose access. All posts, comments and reactions in this channel will be permanently deleted."
								: `This permanently removes your ${target.kind} and its reactions. Replies will stay in the conversation.`}
						</DialogDescription>
					</DialogHeader>
					{!channel && (
						<p className="line-clamp-3 rounded-lg bg-muted px-3 py-2 text-sm whitespace-pre-wrap [overflow-wrap:anywhere]">
							{target.post.body}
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
