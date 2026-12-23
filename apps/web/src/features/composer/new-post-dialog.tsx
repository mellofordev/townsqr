import {
	ArrowsInSimpleIcon,
	ArrowsOutSimpleIcon,
	CaretDownIcon,
	CheckIcon,
	XIcon,
} from "@phosphor-icons/react";
import type { LiveTown } from "@townsqr/contract/realtime";
import type { WorkspaceView } from "@townsqr/contract/workspace";
import { useLayoutEffect, useRef, useState } from "react";
import { ChannelIcon } from "#/components/channel-icon.tsx";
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
import { prepareResize } from "#/features/composer/dialog-resize.ts";
import { MessageEditor } from "#/features/composer/message-editor.tsx";
import { useComposer } from "#/features/composer/use-composer.ts";
import { TownButton } from "#/features/town/live-room.tsx";
import { isKeyboardInput } from "#/hooks/use-keyboard-input.ts";

export function NewPostDialog({
	workspace,
	channel,
	town,
	open,
	onOpenChange,
	onPosted,
}: WorkspaceView & {
	town?: LiveTown | null;
	open: boolean;
	onOpenChange: (open: boolean) => void;
	onPosted: () => void;
}) {
	const field = useRef<HTMLTextAreaElement>(null);
	const dialog = useRef<HTMLDivElement>(null);
	const [expanded, setExpanded] = useState(false);

	function toggleSize() {
		const popup = dialog.current;
		if (
			popup &&
			!isKeyboardInput() &&
			window.matchMedia?.("(prefers-reduced-motion: no-preference)").matches
		) {
			// Reversing an active transition only needs to change the destination.
			if (!popup.dataset.resizing) prepareResize(popup, expanded);
		} else if (popup) {
			delete popup.dataset.resizing;
		}
		setExpanded(!expanded);
	}

	useLayoutEffect(() => {
		const popup = dialog.current;
		if (!popup?.dataset.resizing) return;
		const resize = popup
			.querySelector(".ui-composer-frame")
			?.getAnimations()[0];
		function finish() {
			// A reversal cancels the previous transition and takes over cleanup.
			if (popup?.hasAttribute("data-expanded") === expanded)
				delete popup.dataset.resizing;
		}
		if (resize) void resize.finished.then(finish, finish);
		else finish();
	}, [expanded]);

	const [selected, setSelected] = useState(
		() =>
			workspace.channels.find((c) => c.slug === "general")?.id ??
			workspace.channels.at(0)?.id,
	);
	const destination =
		channel ?? workspace.channels.find((c) => c.id === selected);
	const draft = useComposer(workspace, () => {
		onOpenChange(false);
		onPosted();
	});
	const { send, disabled } = draft;
	const expandLabel = expanded ? "Restore size" : "Expand composer";
	return (
		<Dialog
			open={open}
			modal={draft.preview === null}
			onOpenChange={(next, details) => {
				if (send.isPending || draft.preview !== null) details.cancel();
				else onOpenChange(next);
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
				ref={dialog}
				data-expanded={expanded ? "" : undefined}
				className="ui-composer top-(--composer-top) max-h-(--composer-limit) translate-y-0 gap-0 p-0 sm:max-w-[min(var(--composer-width),100%-2rem)] data-resizing:overflow-visible data-resizing:bg-transparent data-resizing:shadow-none"
			>
				<div className="ui-composer-frame pointer-events-none absolute inset-0 -z-10 origin-top rounded-[inherit] bg-popover shadow-(--float)" />
				<form
					{...draft.formProps}
					className="flex max-h-[inherit] min-w-0 flex-col gap-3 p-3 sm:p-4"
					onSubmit={(event) => {
						event.preventDefault();
						if (!disabled && destination)
							send.mutate({ kind: "channel", channelId: destination.id });
					}}
				>
					<div className="flex items-center gap-1">
						<DialogTitle
							data-corner="top-left"
							className="mr-auto pl-1 text-md"
						>
							New post
						</DialogTitle>
						<Tooltip>
							<TooltipTrigger
								render={
									<Button
										type="button"
										data-corner="top-right"
										aria-label={expandLabel}
										size="icon-sm"
										variant="ghost"
										onClick={toggleSize}
									/>
								}
							>
								<span className="ui-composer-icon grid" aria-hidden="true">
									<ArrowsOutSimpleIcon
										className={expanded ? "opacity-0" : undefined}
									/>
									<ArrowsInSimpleIcon
										className={expanded ? undefined : "opacity-0"}
									/>
								</span>
							</TooltipTrigger>
							<TooltipContent>{expandLabel}</TooltipContent>
						</Tooltip>
						<Button
							type="button"
							data-corner="top-right"
							aria-label="Close"
							variant="ghost"
							size="icon-sm"
							disabled={send.isPending}
							onClick={() => onOpenChange(false)}
						>
							<XIcon />
						</Button>
					</div>
					<MessageEditor
						draft={draft}
						field={field}
						channelId={destination?.id}
						label="Write a post"
						placeholder="Share an update…"
						postTool={
							destination && (
								<TownButton
									mode="composer"
									channel={destination}
									town={town}
									disabled={send.isPending}
									onAction={() => {
										onOpenChange(false);
										onPosted();
									}}
								/>
							)
						}
					/>
					{!destination && (
						<p role="alert" className="text-sm text-muted-foreground">
							Channel removed. Choose another channel to post your draft.
						</p>
					)}
					<div className="flex min-w-0 items-center justify-between gap-3">
						{channel ? (
							<span
								data-corner="bottom-left"
								className="flex h-7 min-w-0 items-center gap-1.5 rounded-full bg-muted px-3 text-sm font-medium"
							>
								<ChannelIcon
									channel={channel}
									className="size-3.5 shrink-0 text-muted-foreground"
								/>
								<span className="truncate">{channel.name}</span>
							</span>
						) : (
							<DropdownMenu>
								<DropdownMenuTrigger
									render={
										<Button
											data-corner="bottom-left"
											variant="secondary"
											size="sm"
											type="button"
											className="min-w-0 shrink gap-1.5 px-2.5"
											aria-label="Post to channel"
											disabled={send.isPending}
										/>
									}
								>
									<ChannelIcon
										channel={destination}
										className="size-3.5 text-muted-foreground"
									/>
									<span className="truncate">
										{destination?.name ?? "Choose channel"}
									</span>
									<CaretDownIcon className="size-3.5 text-muted-foreground" />
								</DropdownMenuTrigger>
								<DropdownMenuContent
									className="w-56 max-w-[85vw]"
									sideOffset={6}
								>
									{workspace.channels.map((item) => (
										<DropdownMenuItem
											key={item.id}
											onClick={() => {
												if (item.id !== destination?.id) draft.setPeople([]);
												setSelected(item.id);
											}}
										>
											<ChannelIcon channel={item} />
											<span className="truncate">{item.name}</span>
											{destination?.id === item.id && (
												<CheckIcon className="ml-auto" />
											)}
										</DropdownMenuItem>
									))}
								</DropdownMenuContent>
							</DropdownMenu>
						)}
						<Button
							data-corner="bottom-right"
							type="submit"
							className="min-w-16 px-3.5"
							disabled={disabled || !destination}
							loading={send.isPending}
						>
							Post
						</Button>
					</div>
				</form>
			</DialogContent>
		</Dialog>
	);
}
