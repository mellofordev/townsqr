import { Collapsible } from "@base-ui/react/collapsible";
import {
	ArrowLeftIcon,
	CaretRightIcon,
	CheckIcon,
	DotsThreeIcon,
	GearSixIcon,
	GraphIcon,
	NewspaperIcon,
	NotePencilIcon,
	PlusIcon,
	SlidersHorizontalIcon,
	UsersIcon,
} from "@phosphor-icons/react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
	Link,
	Navigate,
	useLocation,
	useNavigate,
	useRouter,
} from "@tanstack/react-router";
import { useRef, useState } from "react";
import { ChannelIcon } from "#/components/channel-icon.tsx";
import { NewPostDialog } from "#/components/composer.tsx";
import { Feed, type FeedDisplay } from "#/components/feed.tsx";
import { Invite } from "#/components/invite.tsx";
import { TownButton } from "#/components/live-room.tsx";
import { WorkspaceShell } from "#/components/shell.tsx";
import { Button } from "#/components/ui/button.tsx";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
	DialogTrigger,
} from "#/components/ui/dialog.tsx";
import {
	DropdownMenu,
	DropdownMenuCheckboxItem,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from "#/components/ui/dropdown-menu.tsx";
import { Input } from "#/components/ui/input.tsx";
import { Label } from "#/components/ui/label.tsx";
import {
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from "#/components/ui/tooltip.tsx";
import { createChannel } from "#/functions/channels.ts";
import { mutationToast } from "#/lib/mutation-toast.ts";
import { cn } from "#/lib/utils.ts";
import { useRoom } from "#/store/room.ts";
import { invalidateWorkspace, workspaceOptions } from "#/store/workspace.ts";
import type { PostId } from "#/types/model.ts";
import type { Channel, Workspace, WorkspaceView } from "#/types/workspace.ts";

export function WorkspacePage({
	workspace: initial,
	channel: initialChannel,
	postId,
}: WorkspaceView & { postId?: PostId }) {
	const { data } = useQuery({
		...workspaceOptions(initial.user.id),
		initialData: initial,
	});
	const viewport = useRef<HTMLElement>(null);
	const [composing, setComposing] = useState(false);
	const router = useRouter();
	const navigate = useNavigate();
	const fromFeed = useLocation({
		select: (location) => location.state.fromFeed,
	});
	function goBack() {
		if (fromFeed) router.history.back();
		else
			void navigate({ to: ".", search: {}, resetScroll: false, replace: true });
	}
	function newPost() {
		setComposing(true);
	}
	const [display, setDisplay] = useState<FeedDisplay>({
		groupByDay: false,
	});
	const workspace = data?.id === initial.id ? data : initial;
	const channel =
		workspace.channels.find((item) => item.id === initialChannel?.id) ?? null;
	const town = useRoom(workspace, channel);
	if (initialChannel && !channel) return <Navigate to="/" replace />;
	if (channel && channel.slug !== initialChannel?.slug) {
		return (
			<Navigate
				to="/channels/$channelId"
				params={{ channelId: channel.slug }}
				search={{ post: postId }}
				replace
			/>
		);
	}
	const canPost = workspace.channels.length > 0;
	return (
		<WorkspaceShell
			workspace={workspace}
			section="home"
			sidebar={(close) => (
				<Navigation workspace={workspace} channel={channel} close={close} />
			)}
			leading={
				postId && (
					<>
						<Button
							aria-label="Back to feed"
							variant="ghost"
							size="sm"
							className="min-w-0 shrink gap-1.5 px-2 text-muted-foreground"
							onClick={goBack}
						>
							<ArrowLeftIcon />
							<span className="truncate">
								{channel ? `#${channel.name}` : "Feed"}
							</span>
						</Button>
						<CaretRightIcon className="size-3.5 shrink-0 text-muted-foreground/60" />
						<h1 className="shrink-0 px-1 text-md font-medium">Post</h1>
					</>
				)
			}
			title={
				<>
					{channel && (
						<ChannelIcon
							channel={channel}
							className="ml-1 size-4 shrink-0 text-muted-foreground"
						/>
					)}
					<h1 className="truncate px-1 text-md font-medium">
						{channel?.name ?? "Feed"}
					</h1>
					{channel && workspace.canManageWorkspace && (
						<ChannelMenu channel={channel} />
					)}
				</>
			}
			actions={
				<>
					{town && channel && (
						<TownButton channel={channel} town={town} mode="header" />
					)}
					{!postId && <DisplayMenu display={display} onChange={setDisplay} />}
					{canPost && (
						<Button
							onClick={newPost}
							size="sm"
							aria-label="New post"
							className="ml-1 pr-3 pl-2.5 max-[28rem]:aspect-square max-[28rem]:p-0"
						>
							<NotePencilIcon className="min-[28rem]:hidden" />
							<PlusIcon className="max-[28rem]:hidden" />
							<span className="max-[28rem]:hidden">New post</span>
						</Button>
					)}
				</>
			}
		>
			<Feed
				display={display}
				viewport={viewport}
				postId={postId}
				onNewPost={newPost}
				key={`feed-${workspace.id}-${channel?.id ?? ""}`}
				workspace={workspace}
				channel={channel}
			/>
			{canPost && (
				<NewPostDialog
					town={town}
					key={channel?.id ?? workspace.id}
					workspace={workspace}
					channel={channel}
					open={composing}
					onOpenChange={setComposing}
					onPosted={() => {
						if (postId) void navigate({ to: ".", search: {}, replace: true });
						viewport.current?.scrollTo({ top: 0 });
					}}
				/>
			)}
		</WorkspaceShell>
	);
}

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

function DisplayMenu({
	display,
	onChange,
}: {
	display: FeedDisplay;
	onChange: (value: FeedDisplay) => void;
}) {
	return (
		<DropdownMenu>
			<Tooltip>
				<TooltipTrigger
					render={
						<DropdownMenuTrigger
							render={
								<Button
									variant="outline"
									size="icon-sm"
									aria-label="Display"
									className="text-muted-foreground hover:text-foreground"
								/>
							}
						/>
					}
				>
					<SlidersHorizontalIcon />
				</TooltipTrigger>
				<TooltipContent side="bottom">Display options</TooltipContent>
			</Tooltip>
			<DropdownMenuContent
				align="end"
				aria-label="Feed display"
				className="w-52"
			>
				<DropdownMenuCheckboxItem
					checked={display.groupByDay}
					onCheckedChange={(groupByDay) => onChange({ ...display, groupByDay })}
				>
					Group by date{" "}
					{display.groupByDay && <CheckIcon className="ml-auto" />}
				</DropdownMenuCheckboxItem>
			</DropdownMenuContent>
		</DropdownMenu>
	);
}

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
			<Collapsible.Root
				defaultOpen
				className="mt-5 flex min-h-0 flex-1 flex-col"
			>
				<div className="mb-0.5 flex shrink-0 items-center justify-between pr-1">
					<Collapsible.Trigger className="ui-row flex h-7 min-w-0 flex-1 items-center gap-1 rounded-lg px-2 text-xs font-medium text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 pointer-coarse:h-10">
						Channels
						<CaretRightIcon className="ui-disclosure size-3" />
					</Collapsible.Trigger>
					{workspace.canManageWorkspace && (
						<CreateChannel workspace={workspace} close={close} />
					)}
				</div>
				<Collapsible.Panel className="ui-channel-list min-h-0 overflow-y-auto overscroll-y-contain">
					{workspace.channels.map((item) => (
						<Link
							key={item.id}
							to="/channels/$channelId"
							params={{ channelId: item.slug }}
							onClick={close}
							className={link(channel?.id === item.id)}
						>
							<ChannelIcon channel={item} />
							<span className="truncate">{item.name}</span>
						</Link>
					))}
				</Collapsible.Panel>
			</Collapsible.Root>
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
			createChannel({ data: { organizationId: workspace.id, name } }),
		onSuccess: async ({ slug }) => {
			await invalidateWorkspace(client, workspace);
			setOpen(false);
			close?.();
			await navigate({
				to: "/channels/$channelId",
				params: { channelId: slug },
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
