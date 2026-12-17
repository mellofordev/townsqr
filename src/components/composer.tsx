import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
	ArrowUp,
	Check,
	ChevronDown,
	Hash,
	Maximize2,
	Minimize2,
	Reply,
	X,
} from "lucide-react";
import {
	type ChangeEvent,
	type KeyboardEvent,
	type RefObject,
	useRef,
	useState,
} from "react";
import { Button } from "#/components/ui/button.tsx";
import { Dialog, DialogContent, DialogTitle } from "#/components/ui/dialog.tsx";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from "#/components/ui/dropdown-menu.tsx";
import {
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from "#/components/ui/tooltip.tsx";
import { type Post, publish } from "#/lib/feed.ts";
import { maxBodyLength, type PostId, type PostTarget } from "#/lib/model.ts";
import { cn } from "#/lib/utils.ts";
import type { Channel, Workspace } from "#/lib/workspace.ts";

function useComposer(workspace: Workspace, onSent: (id: PostId) => void) {
	const [body, setBody] = useState("");
	const client = useQueryClient();
	const send = useMutation({
		mutationFn: (target: PostTarget) =>
			publish({ data: { organizationId: workspace.id, body, target } }),
		onSuccess: async (id) => {
			setBody("");
			await client.invalidateQueries({
				queryKey: ["feed", workspace.user.id, workspace.id],
			});
			onSent(id);
		},
	});
	function submitOnShortcut(event: KeyboardEvent<HTMLTextAreaElement>) {
		if (
			!event.nativeEvent.isComposing &&
			event.key === "Enter" &&
			(event.ctrlKey || event.metaKey)
		) {
			event.preventDefault();
			event.currentTarget.form?.requestSubmit();
		}
	}
	const fieldProps = {
		value: body,
		readOnly: send.isPending,
		maxLength: maxBodyLength,
		onChange: (event: ChangeEvent<HTMLTextAreaElement>) =>
			setBody(event.target.value),
		onKeyDown: submitOnShortcut,
	};
	return { fieldProps, send, disabled: !body.trim() || send.isPending };
}

function SendError() {
	return (
		<p role="alert" className="text-sm text-destructive">
			Could not send. Your draft is still here.
		</p>
	);
}

export function NewPostDialog({
	workspace,
	channel,
	open,
	onOpenChange,
	onPosted,
}: {
	workspace: Workspace;
	channel: Channel | null;
	open: boolean;
	onOpenChange: (open: boolean) => void;
	onPosted: () => void;
}) {
	const field = useRef<HTMLTextAreaElement>(null);
	const [expanded, setExpanded] = useState(false);
	const [selected, setSelected] = useState(
		() =>
			workspace.channels.find((c) => c.slug === "general")?.id ??
			workspace.channels.at(0)?.id,
	);
	const destination =
		channel ?? workspace.channels.find((c) => c.id === selected);
	const { fieldProps, send, disabled } = useComposer(workspace, () => {
		onOpenChange(false);
		onPosted();
	});
	const expandLabel = expanded ? "Restore size" : "Expand composer";
	return (
		<Dialog
			open={open}
			onOpenChange={(next) => {
				if (!send.isPending) onOpenChange(next);
			}}
			onOpenChangeComplete={(next) => {
				if (!next) {
					setExpanded(false);
					send.reset();
				}
			}}
		>
			<DialogContent
				initialFocus={field}
				showCloseButton={false}
				className={cn(
					"top-[12dvh] max-h-[80dvh] translate-y-0 gap-0 p-0 sm:max-w-[min(40rem,100%-2rem)]",
					expanded &&
						"top-[5dvh] max-h-[90dvh] sm:max-w-[min(56rem,100%-2rem)]",
				)}
			>
				<form
					className="flex max-h-[inherit] min-w-0 flex-col gap-3 p-3 sm:p-4"
					onSubmit={(event) => {
						event.preventDefault();
						if (!disabled && destination)
							send.mutate({ kind: "channel", channelId: destination.id });
					}}
				>
					<div className="flex items-center gap-1">
						<DialogTitle className="mr-auto pl-1 text-md">New post</DialogTitle>
						<Tooltip>
							<TooltipTrigger
								render={
									<Button
										type="button"
										aria-label={expandLabel}
										size="icon-sm"
										variant="ghost"
										onClick={() => setExpanded(!expanded)}
									/>
								}
							>
								{expanded ? <Minimize2 /> : <Maximize2 />}
							</TooltipTrigger>
							<TooltipContent>{expandLabel}</TooltipContent>
						</Tooltip>
						<Button
							type="button"
							aria-label="Close"
							variant="ghost"
							size="icon-sm"
							disabled={send.isPending}
							onClick={() => onOpenChange(false)}
						>
							<X />
						</Button>
					</div>
					<textarea
						{...fieldProps}
						ref={field}
						aria-label="Write a post"
						placeholder="Share an update…"
						className={cn(
							"min-h-16 w-full resize-none overscroll-y-contain bg-transparent px-1 text-base leading-relaxed outline-none placeholder:text-muted-foreground/70 sm:text-body",
							expanded ? "h-[58dvh]" : "h-[clamp(6rem,18dvh,10rem)]",
						)}
					/>
					{send.isError && <SendError />}
					{!destination && (
						<p role="alert" className="text-sm text-muted-foreground">
							Channel removed. Choose another channel to post your draft.
						</p>
					)}
					<div className="flex min-w-0 items-center justify-between gap-3">
						{channel ? (
							<span className="flex h-7 min-w-0 items-center gap-1.5 rounded-full bg-muted px-3 text-sm font-medium">
								<Hash className="size-3.5 shrink-0 text-muted-foreground" />
								<span className="truncate">{channel.name}</span>
							</span>
						) : (
							<DropdownMenu>
								<DropdownMenuTrigger
									render={
										<Button
											variant="secondary"
											size="sm"
											type="button"
											className="min-w-0 shrink gap-1.5 px-2.5"
											aria-label="Post to channel"
										/>
									}
								>
									<Hash className="size-3.5 text-muted-foreground" />
									<span className="truncate">
										{destination?.name ?? "Choose channel"}
									</span>
									<ChevronDown className="size-3.5 text-muted-foreground" />
								</DropdownMenuTrigger>
								<DropdownMenuContent
									className="w-56 max-w-[85vw]"
									sideOffset={6}
								>
									{workspace.channels.map((item) => (
										<DropdownMenuItem
											key={item.id}
											onClick={() => setSelected(item.id)}
										>
											<Hash />
											<span className="truncate">{item.name}</span>
											{destination?.id === item.id && (
												<Check className="ml-auto" />
											)}
										</DropdownMenuItem>
									))}
								</DropdownMenuContent>
							</DropdownMenu>
						)}
						<Button
							type="submit"
							className="min-w-16 px-3.5"
							disabled={disabled || !destination}
						>
							{send.isPending ? "Posting…" : "Post"}
						</Button>
					</div>
				</form>
			</DialogContent>
		</Dialog>
	);
}

export function CommentComposer({
	workspace,
	root,
	parent,
	field,
	cancel,
	onSent,
	inline = false,
}: {
	workspace: Workspace;
	root: Post;
	parent: Post;
	field: RefObject<HTMLTextAreaElement | null>;
	cancel: () => void;
	onSent: (id: PostId) => void;
	inline?: boolean;
}) {
	const nested = parent.id !== root.id;
	const { fieldProps, send, disabled } = useComposer(workspace, onSent);
	return (
		<form
			className="ui-control rounded-xl bg-(--field) p-1.5 focus-within:bg-(--field-focus)"
			onSubmit={(event) => {
				event.preventDefault();
				if (!disabled) send.mutate({ kind: "reply", parentId: parent.id });
			}}
		>
			{nested && !inline && (
				<div className="flex min-w-0 items-center gap-1.5 pl-2 text-xs text-muted-foreground">
					<Reply className="size-3.5 shrink-0" />
					<span className="truncate">Replying to {parent.authorName}</span>
					<Button
						variant="ghost"
						type="button"
						size="icon-xs"
						className="ml-auto"
						aria-label="Cancel reply"
						onClick={cancel}
					>
						<X />
					</Button>
				</div>
			)}
			<div className="flex items-end gap-2">
				<textarea
					{...fieldProps}
					ref={field}
					aria-label={nested ? "Write a reply" : "Write a comment"}
					placeholder={
						inline
							? `Reply to ${parent.authorName}…`
							: nested
								? "Write a reply…"
								: "Write a comment…"
					}
					rows={1}
					className="min-h-8 max-h-[min(10rem,25dvh)] min-w-0 flex-1 resize-none overscroll-y-contain bg-transparent px-2 py-1.5 text-base leading-5 outline-none placeholder:text-muted-foreground/70 [field-sizing:content] md:text-md"
					onKeyDown={(event) => {
						if (
							event.key === "Escape" &&
							nested &&
							!event.nativeEvent.isComposing
						)
							cancel();
						else fieldProps.onKeyDown(event);
					}}
				/>
				{inline && (
					<Button
						type="button"
						variant="ghost"
						size="icon"
						aria-label="Cancel reply"
						className="text-muted-foreground"
						onClick={cancel}
					>
						<X />
					</Button>
				)}
				<Button
					type="submit"
					size="icon"
					disabled={disabled}
					aria-label={nested ? "Send reply" : "Send comment"}
				>
					<ArrowUp />
				</Button>
			</div>
			{send.isError && <SendError />}
		</form>
	);
}
