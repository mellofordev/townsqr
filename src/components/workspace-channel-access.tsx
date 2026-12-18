import { Menu } from "@base-ui/react/menu";
import {
	CaretDownIcon,
	CheckIcon,
	LockSimpleIcon,
	UserPlusIcon,
	UsersIcon,
	XIcon,
} from "@phosphor-icons/react";
import {
	useMutation,
	useMutationState,
	useQueryClient,
} from "@tanstack/react-query";
import { useId, useRef, useState } from "react";
import { Avatar } from "#/components/avatar.tsx";
import { ChannelIcon } from "#/components/channel-icon.tsx";
import { SettingsGroup } from "#/components/settings.tsx";
import { Button } from "#/components/ui/button.tsx";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuRadioItem,
	DropdownMenuTrigger,
} from "#/components/ui/dropdown-menu.tsx";
import { Input } from "#/components/ui/input.tsx";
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

import type { ChannelGrant } from "#/types/model.ts";

type Grant = Pick<ChannelGrant, "memberId" | "granted">;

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

// Keep newly revealed controls reachable when editing the last row of the card.
function revealControls(node: HTMLElement | null) {
	node?.scrollIntoView?.({ block: "nearest" });
}

function ChannelMembers({
	channel,
	members,
	pending,
	saving,
	onChange,
}: {
	channel: Channel;
	members: Member[];
	pending: Grant[];
	saving: boolean;
	onChange: (change: Grant) => void;
}) {
	const [open, setOpen] = useState(false);
	const [filter, setFilter] = useState("");
	const id = useId();
	const button = useRef<HTMLButtonElement>(null);
	const pendingByMember = new Map(
		pending.map((change) => [change.memberId, change.granted]),
	);
	const selected = members.filter(
		(m) => pendingByMember.get(m.id) ?? m.channelIds.includes(channel.id),
	);
	const ids = new Set(selected.map((m) => m.id));
	const term = filter.trim().toLowerCase();
	const matches = term
		? members.filter((m) => `${m.name} ${m.email}`.toLowerCase().includes(term))
		: members;
	function close() {
		setOpen(false);
		setFilter("");
		button.current?.focus();
	}
	return (
		<div
			ref={saving ? revealControls : undefined}
			className="-mt-1.5 scroll-mb-16 pb-4 sm:pl-6"
		>
			<div className="flex flex-wrap items-center justify-between gap-2">
				<p className="text-sm text-muted-foreground">
					{members.length
						? "Owners and admins always have access."
						: "This workspace only has owners and admins. They always have access."}
				</p>
				{members.length > 0 && (
					<Button
						ref={button}
						variant="outline"
						size="sm"
						aria-expanded={open}
						aria-controls={open ? id : undefined}
						aria-label={
							open
								? `Close members for #${channel.name}`
								: `Add members to #${channel.name}`
						}
						onClick={() => (open ? close() : setOpen(true))}
					>
						{open ? (
							<>
								<XIcon />
								Close
							</>
						) : (
							<>
								<UserPlusIcon />
								Add members
							</>
						)}
					</Button>
				)}
			</div>
			{open ? (
				<fieldset
					ref={revealControls}
					id={id}
					className="mt-3 min-w-0 scroll-mb-20"
					onKeyDown={(e) => {
						if (e.key === "Escape") {
							e.preventDefault();
							close();
						}
					}}
				>
					<legend className="sr-only">Members of #{channel.name}</legend>
					{members.length > 5 && (
						<Input
							type="search"
							aria-label="Find members"
							placeholder="Find by name or email"
							className="mb-2 h-8"
							value={filter}
							onChange={(e) => setFilter(e.target.value)}
						/>
					)}
					<div className="max-h-60 overflow-y-auto overscroll-contain">
						{matches.map((m) => (
							<label
								key={m.id}
								className="ui-row flex min-h-12 cursor-pointer items-center gap-2.5 rounded-lg px-2 py-1.5"
							>
								<Avatar name={m.name} image={m.image} small />
								<span className="min-w-0 flex-1">
									<span className="block truncate font-medium">{m.name}</span>
									<span className="block truncate text-xs text-muted-foreground">
										{m.email}
									</span>
								</span>
								<input
									type="checkbox"
									className="size-4 shrink-0 accent-foreground"
									checked={ids.has(m.id)}
									disabled={saving}
									aria-disabled={pendingByMember.has(m.id)}
									onChange={(e) => {
										if (!pendingByMember.has(m.id))
											onChange({ memberId: m.id, granted: e.target.checked });
									}}
								/>
							</label>
						))}
						{!matches.length && (
							<p className="p-2 text-muted-foreground">No members found.</p>
						)}
					</div>
				</fieldset>
			) : (
				!!selected.length && (
					<div className="mt-3 flex flex-wrap gap-1.5">
						{selected.slice(0, 5).map((m) => (
							<span
								key={m.id}
								className="flex max-w-full items-center gap-1.5 rounded-full bg-muted py-0.5 pr-0.5 pl-1"
							>
								<Avatar
									name={m.name}
									image={m.image}
									small
									className="size-5"
								/>
								<span className="truncate">{m.name}</span>
								<Button
									variant="ghost"
									size="icon-xs"
									disabled={pendingByMember.has(m.id)}
									aria-label={`Remove ${m.email} from #${channel.name}`}
									onClick={() => onChange({ memberId: m.id, granted: false })}
								>
									<XIcon />
								</Button>
							</span>
						))}
						{selected.length > 5 && (
							<Button variant="ghost" size="sm" onClick={() => setOpen(true)}>
								+{selected.length - 5} more
							</Button>
						)}
					</div>
				)
			)}
		</div>
	);
}
