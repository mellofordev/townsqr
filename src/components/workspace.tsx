import { Collapsible } from "@base-ui/react/collapsible";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
	Link,
	Navigate,
	useLocation,
	useNavigate,
	useRouter,
} from "@tanstack/react-router";
import {
	ArrowLeft,
	Check,
	ChevronDown,
	ChevronRight,
	Copy,
	Hash,
	Newspaper,
	PanelLeft,
	Plus,
	SlidersHorizontal,
	SquarePen,
	UserPlus,
} from "lucide-react";
import { type ReactNode, useRef, useState } from "react";
import { NewPostDialog } from "#/components/composer.tsx";
import { DeleteMenu } from "#/components/delete-menu.tsx";
import { Feed, type FeedDisplay } from "#/components/feed.tsx";
import { ProfileMenu } from "#/components/profile-menu.tsx";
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
	Sheet,
	SheetContent,
	SheetTitle,
	SheetTrigger,
} from "#/components/ui/sheet.tsx";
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
	switchWorkspace,
	type Workspace,
	workspaceOptions,
} from "#/lib/workspace.ts";

type View = { workspace: Workspace; channel: Channel | null };

export function WorkspacePage({
	workspace: initial,
	channel,
	postId,
}: View & { postId?: PostId }) {
	const { data } = useQuery({
		...workspaceOptions(initial.user.id),
		initialData: initial,
		refetchInterval: 30_000,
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
	const [collapsed, setCollapsed] = useState(false);
	const [display, setDisplay] = useState<FeedDisplay>({
		groupByDay: false,
	});
	const workspace = data?.id === initial.id ? data : initial;
	const [open, setOpen] = useState(false);
	if (channel && !workspace.channels.some((item) => item.id === channel.id))
		return <Navigate to="/" replace />;
	const compose = workspace.channels.length > 0 && (
		<Tooltip>
			<TooltipTrigger
				render={
					<Button
						aria-label="Compose post"
						size="icon-sm"
						variant="ghost"
						className="text-muted-foreground hover:text-foreground"
						onClick={newPost}
					/>
				}
			>
				<SquarePen className="size-4" />
			</TooltipTrigger>
			<TooltipContent side="bottom">New post</TooltipContent>
		</Tooltip>
	);
	return (
		<div className="workspace-shell flex h-dvh overflow-hidden text-foreground bg-(--workspace)">
			<aside
				className={cn("hidden w-56 shrink-0 lg:w-60", !collapsed && "md:block")}
			>
				<Navigation workspace={workspace} channel={channel} action={compose} />
			</aside>
			<main
				className={cn(
					"flex min-w-0 flex-1 flex-col overflow-hidden bg-(--feed) md:my-2 md:mr-2 md:rounded-xl md:shadow-[0_0_0_1px_var(--panel-ring)]",
					collapsed && "md:ml-2",
				)}
			>
				<header className="flex h-12 shrink-0 items-center gap-1 px-2 sm:px-3">
					{postId ? (
						<>
							<Button
								aria-label="Back to feed"
								variant="ghost"
								size="sm"
								className="min-w-0 shrink gap-1.5 px-2 text-muted-foreground"
								onClick={goBack}
							>
								<ArrowLeft />
								<span className="truncate">
									{channel ? `#${channel.name}` : "Feed"}
								</span>
							</Button>
							<ChevronRight className="size-3.5 shrink-0 text-muted-foreground/60" />
							<h1 className="shrink-0 px-1 text-md font-medium">Post</h1>
						</>
					) : (
						<>
							<Sheet open={open} onOpenChange={setOpen}>
								<SheetTrigger
									render={
										<Button
											variant="ghost"
											size="icon"
											className="md:hidden"
											aria-label="Open channels"
										/>
									}
								>
									<PanelLeft />
								</SheetTrigger>
								<SheetContent
									side="left"
									className="max-w-64 gap-0 bg-(--workspace) data-[side=left]:border-0"
									showCloseButton={false}
								>
									<SheetTitle className="sr-only">
										Workspace navigation
									</SheetTitle>
									<Navigation
										workspace={workspace}
										channel={channel}
										close={() => setOpen(false)}
									/>
								</SheetContent>
							</Sheet>
							<Tooltip>
								<TooltipTrigger
									render={
										<Button
											variant="ghost"
											size="icon-sm"
											className="hidden text-muted-foreground aria-expanded:bg-transparent aria-expanded:text-muted-foreground md:inline-flex"
											aria-label={collapsed ? "Show sidebar" : "Hide sidebar"}
											aria-expanded={!collapsed}
											onClick={() => setCollapsed(!collapsed)}
										/>
									}
								>
									<PanelLeft />
								</TooltipTrigger>
								<TooltipContent side="bottom">
									{collapsed ? "Show sidebar" : "Hide sidebar"}
								</TooltipContent>
							</Tooltip>
							{channel && (
								<Hash className="ml-1 size-4 shrink-0 text-muted-foreground" />
							)}
							<h1 className="truncate px-1 text-md font-medium">
								{channel?.name ?? "Feed"}
							</h1>
							{channel && workspace.canManageChannels && (
								<DeleteMenu
									key={channel.id}
									workspace={workspace}
									target={{ kind: "channel", channel }}
								/>
							)}
						</>
					)}
					<div className="ml-auto flex shrink-0 items-center gap-1">
						{!postId && <DisplayMenu display={display} onChange={setDisplay} />}
						{workspace.channels.length > 0 && (
							<Button
								onClick={newPost}
								variant="ghost"
								size="sm"
								aria-label="New post"
								className="max-[28rem]:w-7 max-[28rem]:p-0"
							>
								<SquarePen className="min-[28rem]:hidden" />
								<Plus className="max-[28rem]:hidden" />
								<span className="max-[28rem]:hidden">New post</span>
							</Button>
						)}
					</div>
				</header>
				<Feed
					display={display}
					viewport={viewport}
					postId={postId}
					onNewPost={newPost}
					key={workspace.id + (channel?.id ?? "")}
					workspace={workspace}
					channel={channel}
				/>
			</main>
			{workspace.channels.length > 0 && (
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
		</div>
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
									variant="ghost"
									size="icon-sm"
									aria-label="Display"
									className="text-muted-foreground hover:text-foreground"
								/>
							}
						/>
					}
				>
					<SlidersHorizontal />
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
					Group by date {display.groupByDay && <Check className="ml-auto" />}
				</DropdownMenuCheckboxItem>
			</DropdownMenuContent>
		</DropdownMenu>
	);
}

function Navigation({
	workspace,
	channel,
	action,
	close,
}: View & { action?: ReactNode; close?: () => void }) {
	const change = useMutation({
		mutationFn: (organizationId: string) =>
			switchWorkspace({ data: { organizationId } }),
		onSuccess: () => window.location.assign("/"),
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
			aria-label="Workspace"
			className="workspace-nav flex h-full min-h-0 flex-col px-2 pb-2"
		>
			<div className="mb-2 flex h-14 shrink-0 items-center justify-between gap-1 pr-0.5">
				<DropdownMenu>
					<DropdownMenuTrigger
						render={
							<Button
								variant="ghost"
								className="ui-row h-8 min-w-0 shrink justify-start gap-2 px-1.5 hover:bg-(--workspace-hover) aria-expanded:bg-(--workspace-selected)"
							/>
						}
					>
						<span
							aria-hidden="true"
							className="grid size-5 shrink-0 place-items-center rounded-[6px] bg-foreground text-[11px] font-semibold text-background"
						>
							{workspace.name.slice(0, 1).toUpperCase()}
						</span>
						<span className="truncate text-md font-semibold tracking-[-0.01em]">
							{workspace.name}
						</span>
						<ChevronDown className="size-3.5 text-muted-foreground" />
					</DropdownMenuTrigger>
					<DropdownMenuContent className="w-56" sideOffset={4}>
						{workspace.choices.map((item) => (
							<DropdownMenuItem
								key={item.id}
								disabled={change.isPending}
								onClick={() => {
									if (item.id !== workspace.id) change.mutate(item.id);
								}}
							>
								<span className="truncate">{item.name}</span>
								{item.id === workspace.id && <Check className="ml-auto" />}
							</DropdownMenuItem>
						))}
						<DropdownMenuItem render={<Link to="/join" />}>
							<Plus />
							Join workspace
						</DropdownMenuItem>
					</DropdownMenuContent>
				</DropdownMenu>
				{action}
			</div>
			<Link
				to="/"
				className={link(!channel)}
				activeOptions={{ exact: true }}
				onClick={close}
			>
				<Newspaper className="size-4" />
				Feed
			</Link>
			<Collapsible.Root
				defaultOpen
				className="mt-5 flex min-h-0 flex-1 flex-col"
			>
				<div className="mb-0.5 flex shrink-0 items-center justify-between pr-1">
					<Collapsible.Trigger className="ui-row flex h-7 min-w-0 flex-1 items-center gap-1 rounded-lg px-2 text-xs font-medium text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 pointer-coarse:h-10">
						Channels
						<ChevronRight aria-hidden="true" className="ui-disclosure size-3" />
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
							<Hash />
							<span className="truncate">{item.name}</span>
						</Link>
					))}
				</Collapsible.Panel>
			</Collapsible.Root>
			{change.isError && (
				<p role="alert" className="p-2 text-xs text-destructive">
					Could not switch workspaces. Try again.
				</p>
			)}
			{workspace.inviteCode && <Invite code={workspace.inviteCode} />}
			<ProfileMenu workspace={workspace} />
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
					<Plus />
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
						className="ui-row mt-2 h-[34px] justify-start gap-2 rounded-lg px-2 text-foreground/70 hover:bg-(--workspace-hover) [&_svg]:text-foreground/50"
					/>
				}
			>
				<UserPlus />
				Invite people
			</DialogTrigger>
			<DialogContent>
				<DialogHeader>
					<DialogTitle>Invite people</DialogTitle>
					<DialogDescription>
						Anyone with the link or code can join this workspace and see all
						channels.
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
						<Copy />
						<Check />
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
