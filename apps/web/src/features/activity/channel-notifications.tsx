import { useMutation, useQuery } from "@tanstack/react-query";
import {
	channelLevel,
	preferencesOptions,
} from "@townsqr/client/notifications";
import type { NotificationLevel } from "@townsqr/contract/notifications";
import type { Channel, Workspace } from "@townsqr/contract/workspace";
import { toast } from "sonner";
import {
	BellIcon,
	BellRingingIcon,
	BellSlashIcon,
	CheckIcon,
} from "#/components/icons.tsx";
import { Button } from "#/components/ui/button.tsx";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuRadioGroup,
	DropdownMenuRadioItem,
	DropdownMenuTrigger,
} from "#/components/ui/dropdown-menu.tsx";
import { api } from "#/lib/api.ts";

const levels = [
	{
		level: "all",
		label: "All new posts",
		hint: "Plus mentions and replies",
		icon: BellRingingIcon,
	},
	{
		level: "mentions",
		label: "Mentions and replies",
		hint: "Default",
		icon: BellIcon,
	},
	{
		level: "none",
		label: "Nothing",
		hint: "Mute this channel",
		icon: BellSlashIcon,
	},
] as const;

export function ChannelNotifications({
	workspace,
	channel,
}: {
	workspace: Workspace;
	channel: Channel;
}) {
	const preferences = useQuery(preferencesOptions(api, workspace));
	const level = channelLevel(preferences.data, channel.id);
	const current = levels.find((item) => item.level === level) ?? levels[1];
	const change = useMutation({
		mutationFn: (next: NotificationLevel) =>
			api.notifications.setPreference({
				organizationId: workspace.id,
				channelId: channel.id,
				level: next,
			}),
		onError: () => toast.error("Could not change notifications."),
	});
	const Icon = current.icon;
	return (
		<DropdownMenu>
			<DropdownMenuTrigger
				render={
					<Button
						variant="ghost"
						size="icon-sm"
						aria-label={`Notifications for #${channel.name}: ${current.label}`}
						className="text-muted-foreground"
						disabled={preferences.isPending}
					/>
				}
			>
				<Icon />
			</DropdownMenuTrigger>
			<DropdownMenuContent
				align="end"
				aria-label={`Notifications for #${channel.name}`}
				className="w-60 max-w-[calc(100vw-1.5rem)]"
			>
				<DropdownMenuRadioGroup
					value={level}
					onValueChange={(next: NotificationLevel) => {
						if (next !== level) change.mutate(next);
					}}
				>
					{levels.map((item) => (
						<DropdownMenuRadioItem
							key={item.level}
							value={item.level}
							closeOnClick
						>
							<item.icon className="text-muted-foreground" />
							<span className="flex-1">
								{item.label}
								<span className="block text-xs text-muted-foreground">
									{item.hint}
								</span>
							</span>
							{level === item.level && <CheckIcon weight="bold" />}
						</DropdownMenuRadioItem>
					))}
				</DropdownMenuRadioGroup>
			</DropdownMenuContent>
		</DropdownMenu>
	);
}
