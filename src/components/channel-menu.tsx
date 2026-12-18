import { DotsThreeIcon, GearSixIcon, UsersIcon } from "@phosphor-icons/react";

import { Link } from "@tanstack/react-router";

import { Button } from "#/components/ui/button.tsx";

import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from "#/components/ui/dropdown-menu.tsx";

import type { Channel } from "#/types/workspace.ts";

export function ChannelMenu({ channel }: { channel: Channel }) {
	const params = { channelId: channel.id };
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
					render={<Link to="/settings/channels/$channelId" params={params} />}
				>
					<GearSixIcon className="text-muted-foreground" />
					Manage channel
				</DropdownMenuItem>
				<DropdownMenuItem
					render={
						<Link
							to="/settings/channels/$channelId"
							params={params}
							search={{ tab: "access" }}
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
