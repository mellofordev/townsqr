import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Ellipsis, Trash2 } from "lucide-react";
import { useRef, useState } from "react";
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
import { deletePost, type Post } from "#/lib/feed.ts";
import { cn } from "#/lib/utils.ts";
import {
	type Channel,
	deleteChannel,
	type Workspace,
	workspaceOptions,
} from "#/lib/workspace.ts";

type Target =
	| { kind: "channel"; channel: Channel }
	| { kind: "post" | "comment"; post: Post };

export function DeleteMenu({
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
		onSuccess: async () => {
			setConfirming(false);
			await Promise.all([
				client.invalidateQueries({
					queryKey: ["feed", workspace.user.id, workspace.id],
				}),
				target.kind === "channel" &&
					client.invalidateQueries({
						queryKey: workspaceOptions(workspace.user.id).queryKey,
					}),
			]);
		},
	});
	const channel = target.kind === "channel";
	const label = channel
		? "Channel"
		: target.kind === "post"
			? "Post"
			: "Comment";

	return (
		<>
			<DropdownMenu>
				<DropdownMenuTrigger
					render={
						<Button
							ref={trigger}
							variant="ghost"
							size="icon-sm"
							className={cn(
								"relative z-10 rounded-full text-muted-foreground [&_svg]:size-4",
								target.kind === "comment" && "size-6",
							)}
							aria-label={`${label} actions`}
						/>
					}
				>
					<Ellipsis />
				</DropdownMenuTrigger>
				<DropdownMenuContent align="end" className="min-w-40">
					<DropdownMenuItem
						className="text-destructive data-highlighted:bg-destructive/10"
						onClick={() => {
							remove.reset();
							setConfirming(true);
						}}
					>
						<Trash2 /> Delete {target.kind}
					</DropdownMenuItem>
				</DropdownMenuContent>
			</DropdownMenu>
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
						<p className="line-clamp-3 rounded-xl bg-muted px-3 py-2 text-sm whitespace-pre-wrap [overflow-wrap:anywhere]">
							{target.post.body}
						</p>
					)}
					{remove.isError && (
						<p role="alert" className="text-sm text-destructive">
							Could not delete this {target.kind}. Refresh and try again.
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
							disabled={remove.isPending}
							onClick={() => remove.mutate()}
						>
							{remove.isPending ? "Deleting…" : `Delete ${target.kind}`}
						</Button>
					</div>
				</DialogContent>
			</Dialog>
		</>
	);
}
