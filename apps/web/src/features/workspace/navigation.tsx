import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { invalidateWorkspace } from "@townsqr/client/workspace";
import type { Workspace } from "@townsqr/contract/workspace";
import { channelName } from "@townsqr/contract/workspace";
import { useState } from "react";
import { toast } from "sonner";
import { ChannelIcon } from "#/components/channel-icon.tsx";
import {
	BellIcon,
	CaretRightIcon,
	ChatCircleIcon,
	CircleNotchIcon,
	CpuIcon,
	FolderSimpleIcon,
	HouseIcon,
	PlusIcon,
} from "#/components/icons.tsx";
import { Button } from "#/components/ui/button.tsx";
import {
	Collapsible,
	CollapsibleContent,
	CollapsibleTrigger,
} from "#/components/ui/collapsible.tsx";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
	DialogTrigger,
} from "#/components/ui/dialog.tsx";
import { Input } from "#/components/ui/input.tsx";
import { Label } from "#/components/ui/label.tsx";
import {
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from "#/components/ui/tooltip.tsx";
import {
	useDirectUnread,
	useUnread,
} from "#/features/activity/use-activity.ts";
import { useCompose } from "#/features/composer/compose-state.ts";
import { useSessionActivity } from "#/features/sessions/use-sessions.ts";
import { TownActivity } from "#/features/town/town-activity.tsx";
import { UpsellCard } from "#/features/upsell/upsell-card.tsx";
import { api } from "#/lib/api.ts";
import { channelLink, feedLink } from "#/lib/links.ts";
import { useWorkspace } from "#/store/workspace.ts";
import { AccountMenu } from "./account-menu.tsx";
import { Invite } from "./invite.tsx";
import { WorkspaceMenu } from "./workspace-menu.tsx";

const row =
	"ui-row flex h-[34px] min-w-0 shrink-0 items-center gap-2.5 rounded-lg px-2 text-sm font-medium text-foreground/70 outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/60 aria-[current=page]:text-foreground pointer-coarse:h-11 [&_img]:size-[18px] [&_svg]:size-[18px] [&_svg]:shrink-0 [&:not([aria-current]):not(:hover)_svg:not([data-tinted])]:text-foreground/50";

function Count({ value }: { value: number }) {
	if (!value) return null;
	return (
		<span
			aria-hidden="true"
			className="ml-auto grid h-[18px] min-w-[18px] place-items-center rounded-full bg-destructive px-1.5 text-[10px] leading-none font-semibold text-white tabular-nums"
		>
			{value > 99 ? "99+" : value}
		</span>
	);
}

function NewPostButton({ close }: { close?: () => void }) {
	const workspace = useWorkspace();
	const { newPost } = useCompose();
	if (!workspace.channels.length) return null;
	return (
		<Button
			className="ui-primary-white h-9 w-full rounded-lg text-sm text-neutral-900"
			onClick={() => {
				newPost();
				close?.();
			}}
		>
			New post
		</Button>
	);
}

function AgentsLink({ close }: { close?: () => void }) {
	const workspace = useWorkspace();
	const { unread, working } = useSessionActivity(workspace);
	const label = [
		"Agents",
		unread && `${unread} unread`,
		working && "working",
	].filter(Boolean);
	return (
		<Link
			to="/$workspace/agents/{-$sessionId}"
			params={{ workspace: workspace.slug }}
			className={row}
			aria-label={label.join(", ")}
			onClick={close}
		>
			{({ isActive }) => (
				<>
					<CpuIcon weight={isActive ? "fill" : "regular"} />
					Agents
					{working && (
						<CircleNotchIcon
							data-tinted
							className="ml-auto size-3.5! text-muted-foreground motion-safe:animate-spin"
						/>
					)}
					{!working && <Count value={unread} />}
				</>
			)}
		</Link>
	);
}

export function Navigation({ close }: { close?: () => void }) {
	const workspace = useWorkspace();
	const unread = useUnread(workspace);
	const directByPerson = useDirectUnread(workspace);
	let direct = 0;
	for (const count of directByPerson.values()) direct += count;
	const label = (name: string, count: number) =>
		count ? `${name}, ${count} unread` : name;
	return (
		<nav
			aria-label="Workspace"
			className="workspace-nav flex h-full min-h-0 flex-col gap-0.5 px-2 pb-2"
		>
			<div className="flex h-14 shrink-0 items-center">
				<WorkspaceMenu workspace={workspace} close={close} />
			</div>
			<div className="mb-3 shrink-0">
				<NewPostButton close={close} />
			</div>
			<Link
				{...feedLink(workspace.slug, null)}
				className={row}
				activeOptions={{ exact: true }}
				onClick={close}
			>
				{({ isActive }) => (
					<>
						<HouseIcon weight={isActive ? "fill" : "regular"} />
						Home
					</>
				)}
			</Link>
			<Link
				to="/$workspace/activity"
				params={{ workspace: workspace.slug }}
				className={row}
				aria-label={label("Activity", unread)}
				onClick={close}
			>
				{({ isActive }) => (
					<>
						<BellIcon weight={isActive ? "fill" : "regular"} />
						Activity
						<Count value={unread} />
					</>
				)}
			</Link>
			<Link
				to="/$workspace/dm/{-$memberId}"
				params={{ workspace: workspace.slug }}
				className={row}
				aria-label={label("Messages", direct)}
				onClick={close}
			>
				{({ isActive }) => (
					<>
						<ChatCircleIcon weight={isActive ? "fill" : "regular"} />
						Messages
						<Count value={direct} />
					</>
				)}
			</Link>
			<AgentsLink close={close} />
			<Link
				to="/$workspace/files"
				params={{ workspace: workspace.slug }}
				className={row}
				onClick={close}
			>
				{({ isActive }) => (
					<>
						<FolderSimpleIcon weight={isActive ? "fill" : "regular"} />
						Files
					</>
				)}
			</Link>
			<Collapsible defaultOpen className="mt-5 flex min-h-0 flex-1 flex-col">
				<div className="mb-0.5 flex shrink-0 items-center justify-between pr-1">
					<CollapsibleTrigger className="ui-row flex h-7 min-w-0 flex-1 items-center gap-1 rounded-lg px-2 text-xs font-medium text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring/50 pointer-coarse:h-10">
						Channels
						<CaretRightIcon className="ui-disclosure size-3" />
					</CollapsibleTrigger>
					{workspace.canManageWorkspace && (
						<CreateChannel workspace={workspace} close={close} />
					)}
				</div>
				<CollapsibleContent className="ui-channel-list min-h-0 overflow-y-auto overscroll-y-contain">
					{workspace.channels.map((item) => (
						<Link
							key={item.id}
							{...channelLink(workspace.slug, item.slug)}
							onClick={close}
							className={row}
						>
							<ChannelIcon channel={item} />
							<span className="truncate">{item.name}</span>
						</Link>
					))}
				</CollapsibleContent>
			</Collapsible>
			<UpsellCard workspace={workspace} />
			<TownActivity className="mt-2" onNavigate={close} />
			<div className="mt-2 flex shrink-0 items-center justify-between gap-1">
				<AccountMenu close={close} />
				{workspace.inviteCode && <Invite code={workspace.inviteCode} icon />}
			</div>
		</nav>
	);
}

function CreateChannel({
	workspace,
	close,
}: {
	workspace: Workspace;
	close?: () => void;
}) {
	const [open, setOpen] = useState(false);
	const navigate = useNavigate();
	const client = useQueryClient();
	const create = useMutation({
		mutationFn: (name: string) =>
			toast
				.promise(
					async () =>
						api.channels.create({
							organizationId: workspace.id,
							name: channelName.parse(name),
						}),
					{
						loading: "Creating channel…",
						success: "Channel created.",
						error: "Could not create that channel. Try a different name.",
					},
				)
				.unwrap(),
		onSuccess: async ({ slug }) => {
			await invalidateWorkspace(client, workspace);
			setOpen(false);
			close?.();
			await navigate(channelLink(workspace.slug, slug));
		},
	});
	return (
		<Dialog
			open={open}
			onOpenChange={(next) => {
				if (next) create.reset();
				setOpen(next);
			}}
		>
			<Tooltip>
				<TooltipTrigger
					render={
						<DialogTrigger
							render={
								<Button
									aria-label="Create channel"
									className="text-muted-foreground hover:text-foreground pointer-coarse:size-10"
									size="icon-xs"
									variant="ghost"
								/>
							}
						/>
					}
				>
					<PlusIcon />
				</TooltipTrigger>
				<TooltipContent>Create channel</TooltipContent>
			</Tooltip>
			<DialogContent>
				<DialogHeader>
					<DialogTitle>Create channel</DialogTitle>
					<DialogDescription>
						Everyone in {workspace.name} can read and post here.
					</DialogDescription>
				</DialogHeader>
				<form
					className="grid gap-2"
					onSubmit={(e) => {
						e.preventDefault();
						const name = String(new FormData(e.currentTarget).get("name"));
						create.mutate(name);
					}}
				>
					<Label htmlFor="channel">Channel name</Label>
					<Input
						id="channel"
						name="name"
						placeholder="design"
						minLength={2}
						maxLength={40}
						required
						pattern=".*[a-zA-Z0-9].*"
					/>
					<Button
						type="submit"
						className="mt-3 justify-self-end"
						loading={create.isPending}
					>
						Create channel
					</Button>
				</form>
			</DialogContent>
		</Dialog>
	);
}
