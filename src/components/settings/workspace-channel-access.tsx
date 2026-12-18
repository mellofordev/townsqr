import {
	CaretDownIcon,
	CheckIcon,
	LockSimpleIcon,
	UsersIcon,
} from "@phosphor-icons/react";
import { useState } from "react";
import { ChannelMembers } from "#/components/settings/channel-members.tsx";
import { SettingsGroup } from "#/components/settings/layout.tsx";
import { Button } from "#/components/ui/button.tsx";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuRadioGroup,
	DropdownMenuRadioItem,
	DropdownMenuTrigger,
} from "#/components/ui/dropdown-menu.tsx";
import { Input } from "#/components/ui/input.tsx";
import { ChannelIcon } from "#/components/workspace/channel-icon.tsx";
import { useChannelAccessRow } from "#/store/access.ts";
import type { WorkspaceMember as Member } from "#/types/access.ts";
import type { Channel, Workspace } from "#/types/workspace.ts";

type Props = { workspace: Workspace; members: Member[] };

export function WorkspaceChannelAccess({ workspace, members }: Props) {
	const [filter, setFilter] = useState("");
	if (!workspace.channels.length) return null;
	const term = filter.trim().toLowerCase().replace(/^#/, "");
	const matches = workspace.channels.filter((channel) =>
		channel.name.toLowerCase().includes(term),
	);
	const eligible = members.filter((m) => !m.automatic);
	return (
		<section className="mt-9" aria-label="Channel access">
			<div className="mb-3 flex flex-wrap items-center justify-between gap-2 px-4">
				<h2 className="text-body font-semibold">Channel access</h2>
				{(workspace.channels.length > 5 || filter) && (
					<Input
						type="search"
						aria-label="Search channels"
						placeholder="Search channels…"
						className="h-8 max-w-48"
						value={filter}
						onChange={(e) => setFilter(e.target.value)}
					/>
				)}
			</div>
			<SettingsGroup>
				{matches.length === 0 && (
					<p className="py-4 text-muted-foreground">No channels found.</p>
				)}
				{matches.map((channel) => (
					<ChannelAccessRow
						key={channel.id}
						workspace={workspace}
						members={eligible}
						channel={channel}
					/>
				))}
			</SettingsGroup>
		</section>
	);
}

function ChannelAccessRow({
	workspace,
	channel,
	members,
}: Props & { channel: Channel }) {
	const { restricted, visibility, pending, selected, setGrant } =
		useChannelAccessRow(workspace, channel, members);
	const label = restricted ? "Restricted" : "Everyone";
	return (
		<div>
			<div className="flex min-h-14 items-center gap-2">
				<ChannelIcon
					channel={{ ...channel, restricted }}
					className="size-4 shrink-0 text-muted-foreground"
				/>
				<span className="flex-1 truncate text-md font-medium">
					{channel.name}
				</span>
				<DropdownMenu modal={false}>
					<DropdownMenuTrigger
						render={
							<Button
								variant="ghost"
								size="sm"
								className="-mr-2 text-muted-foreground"
								focusableWhenDisabled
								disabled={visibility.isPending || pending.size > 0}
								aria-label={`Manage access for #${channel.name}, currently ${label}`}
							/>
						}
					>
						{label}
						<CaretDownIcon className="size-3" />
					</DropdownMenuTrigger>
					<DropdownMenuContent
						align="end"
						aria-label={`Access to #${channel.name}`}
						className="w-56 max-w-[calc(100vw-1.5rem)]"
					>
						<DropdownMenuRadioGroup
							value={restricted}
							onValueChange={(next: boolean) => {
								if (next !== restricted) visibility.mutate(next);
							}}
						>
							<DropdownMenuRadioItem value={false} closeOnClick>
								<UsersIcon className="text-muted-foreground" />
								<span className="flex-1">
									Everyone
									<span className="block text-xs text-muted-foreground">
										Includes past posts
									</span>
								</span>
								{!restricted && <CheckIcon weight="bold" />}
							</DropdownMenuRadioItem>
							<DropdownMenuRadioItem value={true} closeOnClick>
								<LockSimpleIcon className="text-muted-foreground" />
								<span className="flex-1">
									Restricted
									<span className="block text-xs text-muted-foreground">
										Choose who has access
									</span>
								</span>
								{restricted && <CheckIcon weight="bold" />}
							</DropdownMenuRadioItem>
						</DropdownMenuRadioGroup>
					</DropdownMenuContent>
				</DropdownMenu>
			</div>
			{restricted && (
				<ChannelMembers
					channel={channel}
					members={members}
					pending={pending}
					selected={selected}
					saving={visibility.isPending}
					onChange={setGrant}
				/>
			)}
		</div>
	);
}
