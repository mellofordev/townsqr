import {
	CaretRightIcon,
	GraphIcon,
	NewspaperIcon,
	PlusIcon,
} from "@phosphor-icons/react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { invalidateWorkspace } from "@townsqr/client/workspace";
import type { Workspace } from "@townsqr/contract/workspace";
import { channelName } from "@townsqr/contract/workspace";
import { useState } from "react";
import { toast } from "sonner";
import { ChannelIcon } from "#/components/channel-icon.tsx";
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
import { api } from "#/lib/api.ts";
import { ontologyEnabled } from "#/lib/feature-flags.ts";
import { channelLink, feedLink, ontologyLink } from "#/lib/links.ts";
import { useWorkspace } from "#/store/workspace.ts";
import { Invite } from "./invite.tsx";

export function Navigation({ close }: { close?: () => void }) {
	const workspace = useWorkspace();
	const link =
		"ui-row flex h-[34px] min-w-0 shrink-0 items-center gap-2 rounded-lg px-2 text-sm font-medium text-foreground/70 outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/60 aria-[current=page]:text-foreground pointer-coarse:h-11 [&_svg]:size-4 [&_svg]:shrink-0 [&:not([aria-current])_svg]:text-foreground/50";
	return (
		<nav
			aria-label="Channels"
			className="workspace-nav flex h-full min-h-0 flex-col px-2 pb-2"
		>
			<div className="mb-2 flex h-14 shrink-0 items-center px-2">
				<Link
					to="/$workspace"
					params={{ workspace: workspace.slug }}
					onClick={close}
					className="rounded-md font-brand text-body font-semibold tracking-[-0.01em] outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
				>
					TownSqr
				</Link>
			</div>
			<Link
				{...feedLink(workspace.slug, null)}
				className={link}
				activeOptions={{ exact: true }}
				onClick={close}
			>
				<NewspaperIcon className="size-4" />
				Feed
			</Link>
			{ontologyEnabled() && (
				<Link
					{...ontologyLink(workspace.slug)}
					className={link}
					onClick={close}
				>
					<GraphIcon />
					Ontology
				</Link>
			)}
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
							className={link}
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
