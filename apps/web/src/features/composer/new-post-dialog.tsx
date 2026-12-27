import type { LiveTown } from "@townsqr/contract/realtime";
import type { WorkspaceView } from "@townsqr/contract/workspace";
import { useRef, useState } from "react";
import { ChannelIcon } from "#/components/channel-icon.tsx";
import { CaretDownIcon, CheckIcon } from "#/components/icons.tsx";
import { Button } from "#/components/ui/button.tsx";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from "#/components/ui/dropdown-menu.tsx";
import {
	ComposerDialog,
	DestinationLabel,
} from "#/features/composer/composer-dialog.tsx";
import { RichEditor } from "#/features/composer/rich-editor.tsx";
import { useComposer } from "#/features/composer/use-composer.ts";
import { TownButton } from "#/features/town/live-room.tsx";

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
	const field = useRef<HTMLElement>(null);
	const [selected, setSelected] = useState(
		() =>
			workspace.channels.find((c) => c.slug === "general")?.id ??
			workspace.channels.at(0)?.id,
	);
	const destination =
		channel ?? workspace.channels.find((c) => c.id === selected);
	const finish = () => {
		onOpenChange(false);
		onPosted();
	};
	const draft = useComposer(workspace, finish);
	const { send, disabled } = draft;
	return (
		<ComposerDialog
			title="New post"
			field={field}
			open={open}
			modal={draft.preview === null}
			locked={send.isPending || draft.preview !== null}
			onOpenChange={onOpenChange}
			onClosed={send.reset}
			formProps={draft.formProps}
			onSubmit={() => {
				if (!disabled && destination)
					send.mutate({ kind: "channel", channelId: destination.id });
			}}
			destination={
				channel ? (
					<DestinationLabel>
						<ChannelIcon
							channel={channel}
							className="size-3.5 shrink-0 text-muted-foreground"
						/>
						<span className="truncate">{channel.name}</span>
					</DestinationLabel>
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
						<DropdownMenuContent className="w-56 max-w-[85vw]" sideOffset={6}>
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
				)
			}
		>
			{!destination && (
				<p role="alert" className="text-sm text-muted-foreground">
					Channel removed. Choose another channel to post your draft.
				</p>
			)}
			<RichEditor
				size="post"
				draft={draft}
				field={field}
				channelId={destination?.id}
				label="Write a post"
				placeholder="Share an update, or press / for commands"
				tools={
					destination && (
						<TownButton
							mode="composer"
							channel={destination}
							town={town}
							disabled={send.isPending}
							onAction={finish}
						/>
					)
				}
				actions={
					<Button
						type="submit"
						className="min-w-16 px-3.5"
						disabled={disabled || !destination}
						loading={send.isPending}
					>
						Post
					</Button>
				}
			/>
		</ComposerDialog>
	);
}
