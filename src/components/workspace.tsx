import { Collapsible } from "@base-ui/react/collapsible";
import {
	ArrowLeftIcon,
	CaretRightIcon,
	CheckIcon,
	CopyIcon,
	DotsThreeIcon,
	GearSixIcon,
	NewspaperIcon,
	NotePencilIcon,
	PlusIcon,
	SlidersHorizontalIcon,
	UserPlusIcon,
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
import { Knowledge } from "#/components/knowledge.tsx";
import { LiveRoom } from "#/components/live-room.tsx";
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
import type { PostId } from "#/lib/model.ts";
import { cn } from "#/lib/utils.ts";
import {
	type Channel,
	createChannel,
	type Workspace,
	workspaceOptions,
} from "#/lib/workspace.ts";

type View = { workspace: Workspace; channel: Channel | null };

export function WorkspacePage({
	workspace: initial,
	channel: initialChannel,
	postId,
}: View & { postId?: PostId }) {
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
				<Navigation
					workspace={workspace}
					channel={channel}
					close={close}
					onNewPost={canPost ? newPost : undefined}
				/>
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
					{channel && workspace.canManageChannels && (
						<ChannelMenu channel={channel} />
					)}
				</>
			}
			actions={
				<>
					<LiveRoom
						key={JSON.stringify([workspace.id, workspace.user.id, channel?.id])}
						workspace={workspace}
						channel={channel}
					/>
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

function Navigation({
	workspace,
	channel,
	close,
	onNewPost,
}: View & { close?: () => void; onNewPost?: () => void }) {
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
			<div className="mb-2 flex h-14 shrink-0 items-center justify-between gap-1 pr-0.5 pl-2">
				<h2 className="truncate text-[15px] font-semibold tracking-[-0.01em]">
					{workspace.name}
				</h2>
				{onNewPost && (
					<Tooltip>
						<TooltipTrigger
							render={
								<Button
									aria-label="Compose post"
									size="icon-sm"
									variant="outline"
									onClick={() => {
										close?.();
										onNewPost();
									}}
								/>
							}
						>
							<NotePencilIcon className="size-4" />
						</TooltipTrigger>
						<TooltipContent side="bottom">New post</TooltipContent>
					</Tooltip>
				)}
			</div>
			<Link
				to="/"
				className={link(!channel)}
				activeOptions={{ exact: true }}
				onClick={close}
			>
				<NewspaperIcon className="size-4" />
				Feed
			</Link>
			<Knowledge workspace={workspace} className={link(false)} close={close} />
			<Collapsible.Root
				defaultOpen
				className="mt-5 flex min-h-0 flex-1 flex-col"
			>
				<div className="mb-0.5 flex shrink-0 items-center justify-between pr-1">
					<Collapsible.Trigger className="ui-row flex h-7 min-w-0 flex-1 items-center gap-1 rounded-lg px-2 text-xs font-medium text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 pointer-coarse:h-10">
						Channels
						<CaretRightIcon className="ui-disclosure size-3" />
					</Collapsible.Trigger>
					{workspace.canManageChannels && (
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
		mutationFn: (name: string) =>
			createChannel({ data: { organizationId: workspace.id, name } }),
		onSuccess: async ({ slug }) => {
			await client.invalidateQueries({
				queryKey: workspaceOptions(workspace.user.id).queryKey,
			});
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
					{create.isError && (
						<p role="alert" className="text-sm text-destructive">
							Could not create that channel. Try a different name.
						</p>
					)}
					<Button
						type="submit"
						className="mt-3 justify-self-end"
						disabled={create.isPending}
					>
						Create channel
					</Button>
				</form>
			</DialogContent>
		</Dialog>
	);
}

function Invite({ code }: { code: string }) {
	const copy = useMutation({
		mutationFn: () =>
			navigator.clipboard.writeText(
				`${window.location.origin}/join?inviteCode=${encodeURIComponent(code)}`,
			),
	});
	return (
		<Dialog onOpenChange={() => copy.reset()}>
			<DialogTrigger
				render={
					<Button
						variant="ghost"
						className="ui-row h-[34px] w-full justify-start gap-2 rounded-lg px-2 text-foreground/70 hover:bg-(--workspace-hover) [&_svg]:text-foreground/50"
					/>
				}
			>
				<UserPlusIcon />
				Invite people
			</DialogTrigger>
			<DialogContent>
				<DialogHeader>
					<DialogTitle>Invite people</DialogTitle>
					<DialogDescription>
						Anyone with the link or code can join this workspace. Restricted
						channels require separate access.
					</DialogDescription>
				</DialogHeader>
				<div className="grid gap-2">
					<Label htmlFor="invite-code">Invite code</Label>
					<Input
						id="invite-code"
						readOnly
						value={code}
						className="font-mono"
						onFocus={(event) => event.target.select()}
					/>
				</div>
				<Button onClick={() => copy.mutate()} disabled={copy.isPending}>
					<span
						aria-hidden="true"
						className="ui-copy-icon grid"
						data-copied={copy.isSuccess}
					>
						<CopyIcon />
						<CheckIcon />
					</span>
					<span aria-live="polite">
						{copy.isSuccess ? "Link copied" : "Copy invite link"}
					</span>
				</Button>
				{copy.isError && (
					<p role="alert" className="text-xs">
						Select the code above to copy it manually.
					</p>
				)}
			</DialogContent>
		</Dialog>
	);
}
