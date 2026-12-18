import { Menu } from "@base-ui/react/menu";
import {
	CaretDownIcon,
	CheckIcon,
	LockSimpleIcon,
	UsersIcon,
} from "@phosphor-icons/react";
import {
	useMutation,
	useMutationState,
	useQueryClient,
} from "@tanstack/react-query";
import { useState } from "react";
import {
	ChannelMembers,
	type Grant,
} from "#/components/settings/channel-members.tsx";
import { SettingsGroup } from "#/components/settings/layout.tsx";
import { Button } from "#/components/ui/button.tsx";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuRadioItem,
	DropdownMenuTrigger,
} from "#/components/ui/dropdown-menu.tsx";
import { Input } from "#/components/ui/input.tsx";
import { ChannelIcon } from "#/components/workspace/channel-icon.tsx";
import {
	setChannelMemberAccess,
	updateChannelAccess,
} from "#/functions/channel-access.ts";
import { mutationToast } from "#/lib/mutation-toast.ts";
import { userKeys, workspaceKeys } from "#/store/query-keys.ts";
import type {
	WorkspaceAccessData as Access,
	WorkspaceMember as Member,
} from "#/types/access.ts";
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
	const client = useQueryClient();
	const target = { organizationId: workspace.id, channelId: channel.id };
	const workspaceKey = userKeys(workspace.user.id).workspace;
	const keys = workspaceKeys(workspace.user.id, workspace.id);
	const key = [...keys.access, channel.id];
	const refresh = () => client.invalidateQueries({ queryKey: workspaceKey });
	const visibility = useMutation({
		mutationFn: (restricted: boolean) =>
			updateChannelAccess({ data: { ...target, restricted } }),
		...mutationToast<boolean>({
			loading: `Updating access to #${channel.name}…`,
			success: (restricted) =>
				restricted
					? `#${channel.name} is now restricted.`
					: `Everyone can now access #${channel.name}.`,
			error: `Could not change access to #${channel.name}. Try again.`,
		}),
		onSuccess: refresh,
		onError: () => void refresh(),
	});
	const restricted = visibility.isPending
		? visibility.variables
		: channel.restricted;
	const pending = useMutationState({
		filters: { mutationKey: key, status: "pending" },
		select: (mutation) => mutation.state.variables as Grant,
	});
	const memberName = (id: string) =>
		members.find((member) => member.id === id)?.name ?? "Member";
	const grant = useMutation({
		mutationKey: key,
		mutationFn: (change: Grant) =>
			setChannelMemberAccess({ data: { ...target, ...change } }),
		...mutationToast<Grant>({
			getId: ({ memberId }) => `channel-access-${channel.id}-${memberId}`,
			loading: `Updating members of #${channel.name}…`,
			success: ({ granted, memberId }) =>
				granted
					? `${memberName(memberId)} added to #${channel.name}.`
					: `${memberName(memberId)} removed from #${channel.name}.`,
			error: (_, { memberId }) =>
				`Could not update access for ${memberName(memberId)} in #${channel.name}. Try again.`,
		}),
		onSuccess: async (_, { memberId, granted }) => {
			// Patch only the saved grant. Other checkboxes can save independently.
			const queryKey = keys.workspaceAccess;
			const refreshing = client.isFetching({ queryKey });
			if (refreshing) await client.cancelQueries({ queryKey });
			client.setQueryData<Access>(
				queryKey,
				(current) =>
					current && {
						...current,
						members: current.members.map((m) => {
							if (m.id !== memberId) return m;
							const ids = new Set(m.channelIds);
							if (granted) ids.add(channel.id);
							else ids.delete(channel.id);
							return { ...m, channelIds: [...ids] };
						}),
					},
			);
			if (refreshing) void client.invalidateQueries({ queryKey });
		},
		onError: () => void refresh(),
	});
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
								disabled={visibility.isPending || pending.length > 0}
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
						<Menu.RadioGroup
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
						</Menu.RadioGroup>
					</DropdownMenuContent>
				</DropdownMenu>
			</div>
			{restricted && (
				<ChannelMembers
					channel={channel}
					members={members}
					pending={pending}
					saving={visibility.isPending}
					onChange={grant.mutate}
				/>
			)}
		</div>
	);
}
