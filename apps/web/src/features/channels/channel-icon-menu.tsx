import { useMutation, useQueryClient } from "@tanstack/react-query";
import { invalidateWorkspace } from "@townsqr/client/workspace";
import type { ChannelIcon as Icon } from "@townsqr/contract/channel-icon";
import type { Channel } from "@townsqr/contract/workspace";
import { useState } from "react";
import { toast } from "sonner";
import { ChannelIcon } from "#/components/channel-icon.tsx";
import { Button } from "#/components/ui/button.tsx";
import {
	Popover,
	PopoverContent,
	PopoverTrigger,
} from "#/components/ui/popover.tsx";
import { EmojiPicker } from "#/features/emoji/emoji-picker.tsx";
import { api } from "#/lib/api.ts";
import { useWorkspace } from "#/store/workspace.ts";

export function ChannelIconMenu({
	channel,
	className,
	framed = false,
}: {
	channel: Channel;
	className?: string;
	framed?: boolean;
}) {
	const workspace = useWorkspace();
	const client = useQueryClient();
	const [open, setOpen] = useState(false);
	const save = useMutation({
		mutationFn: (icon: Icon | null) =>
			api.channels.setIcon({
				organizationId: workspace.id,
				channelId: channel.id,
				icon,
			}),
		onSuccess: () => invalidateWorkspace(client, workspace),
		onError: () => {
			toast.error("Could not change the channel icon. Try again.", {
				id: "channel-icon",
			});
		},
	});
	const shown = save.isPending
		? { ...channel, icon: save.variables ?? null }
		: channel;
	if (!workspace.canManageWorkspace)
		return (
			<span className="flex size-7 items-center justify-center text-muted-foreground">
				<ChannelIcon channel={channel} className={className} />
			</span>
		);
	return (
		<Popover open={open} onOpenChange={setOpen}>
			<PopoverTrigger
				render={
					framed ? (
						<Button
							variant="outline"
							size="icon"
							aria-label="Change channel icon"
							className="size-10 rounded-xl text-muted-foreground"
						/>
					) : (
						<Button
							variant="ghost"
							size="icon-sm"
							aria-label="Change channel icon"
							className="text-muted-foreground"
						/>
					)
				}
			>
				<ChannelIcon channel={shown} className={className} />
			</PopoverTrigger>
			<PopoverContent align={framed ? "end" : "start"} className="p-2">
				<EmojiPicker
					icons
					value={shown.icon}
					onPick={(pick, keepOpen) => {
						if (!keepOpen) setOpen(false);
						save.mutate(
							pick.kind === "custom" ? { kind: "custom", id: pick.id } : pick,
						);
					}}
					onRemove={() => {
						setOpen(false);
						save.mutate(null);
					}}
				/>
			</PopoverContent>
		</Popover>
	);
}
