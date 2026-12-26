import { Link } from "@tanstack/react-router";
import type { Channel } from "@townsqr/contract/workspace";
import { DotsThreeIcon, GearSixIcon, UsersIcon } from "#/components/icons.tsx";
import { Button } from "#/components/ui/button.tsx";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from "#/components/ui/dropdown-menu.tsx";
import { channelSettingsLink } from "#/lib/links.ts";
import { useWorkspace } from "#/store/workspace.ts";

export function ChannelMenu({ channel }: { channel: Channel }) {
	const workspace = useWorkspace();
	return (
		<DropdownMenu>
			<DropdownMenuTrigger
				render={
					<Button
						variant="ghost"
						size="icon-sm"
						aria-label="Channel actions"
						className="text-muted-foreground"
					/>
				}
			>
				<DotsThreeIcon weight="bold" />
			</DropdownMenuTrigger>
			<DropdownMenuContent align="start" className="w-48">
				<DropdownMenuItem
					render={
						<Link {...channelSettingsLink(workspace.slug, channel.slug)} />
					}
				>
					<GearSixIcon className="text-muted-foreground" />
					Manage channel
				</DropdownMenuItem>
				<DropdownMenuItem
					render={
						<Link
							{...channelSettingsLink(workspace.slug, channel.slug, "access")}
						/>
					}
				>
					<UsersIcon className="text-muted-foreground" />
					Manage access
				</DropdownMenuItem>
			</DropdownMenuContent>
		</DropdownMenu>
	);
}
