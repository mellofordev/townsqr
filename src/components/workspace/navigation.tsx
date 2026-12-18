import {
	CaretRightIcon,
	GraphIcon,
	NewspaperIcon,
	PlusIcon,
} from "@phosphor-icons/react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link, useLocation, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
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
import { ChannelIcon } from "#/components/workspace/channel-icon.tsx";
import { Invite } from "#/components/workspace/invite.tsx";
import { createChannel } from "#/functions/channels.ts";
import { mutationToast } from "#/lib/mutation-toast.ts";
import { cn } from "#/lib/utils.ts";
import { invalidateWorkspace } from "#/store/workspace.ts";
import type { Workspace, WorkspaceView } from "#/types/workspace.ts";
import { channelName } from "#/types/workspace.ts";

export function Navigation({
	workspace,
	channel,
	close,
}: WorkspaceView & { close?: () => void }) {
	const ontology = useLocation({
		select: (location) => location.pathname === "/ontology",
	});
	const link = (active: boolean) =>
		cn(
			"ui-row flex h-[34px] min-w-0 shrink-0 items-center gap-2 rounded-lg px-2 text-sm font-medium outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/60 pointer-coarse:h-11 [&_svg]:size-4 [&_svg]:shrink-0",
			active
				? "text-foreground"
				: "text-foreground/70 [&_svg]:text-foreground/50",
		);
	return (
		<nav
			aria-label="Channels"
			className="workspace-nav flex h-full min-h-0 flex-col px-2 pb-2"
		>
			<div className="mb-2 flex h-14 shrink-0 items-center px-2">
				<h2 className="truncate text-[15px] font-semibold tracking-[-0.01em]">
					{workspace.name}
				</h2>
			</div>
			<Link
				to="/"
				className={link(!channel && !ontology)}
				activeOptions={{ exact: true }}
				onClick={close}
			>
				<NewspaperIcon className="size-4" />
				Feed
			</Link>
			<Link to="/ontology" className={link(ontology)} onClick={close}>
				<GraphIcon />
				Ontology
			</Link>
			<Collapsible defaultOpen className="mt-5 flex min-h-0 flex-1 flex-col">
				<div className="mb-0.5 flex shrink-0 items-center justify-between pr-1">
					<CollapsibleTrigger className="ui-row flex h-7 min-w-0 flex-1 items-center gap-1 rounded-lg px-2 text-xs font-medium text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 pointer-coarse:h-10">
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
							to="/channels/$channelSlug"
							params={{ channelSlug: item.slug }}
							onClick={close}
							className={link(channel?.id === item.id)}
						>
							<ChannelIcon channel={item} />
							<span className="truncate">{item.name}</span>
						</Link>
					))}
				</CollapsibleContent>
			</Collapsible>
			{workspace.inviteCode && (
				<div className="mt-2 flex h-10 shrink-0 items-center">
					<Invite code={workspace.inviteCode} />
				</div>
			)}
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
		...mutationToast({
			loading: "Creating channel…",
			success: "Channel created.",
			error: "Could not create that channel. Try a different name.",
		}),
		mutationFn: (name: string) =>
			createChannel({
				data: { organizationId: workspace.id, name: channelName.parse(name) },
			}),
		onSuccess: async ({ slug }) => {
			await invalidateWorkspace(client, workspace);
			setOpen(false);
			close?.();
			await navigate({
				to: "/channels/$channelSlug",
				params: { channelSlug: slug },
			});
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
