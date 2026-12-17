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
	ChevronRight,
	Copy,
	Hash,
	Newspaper,
	Plus,
	SlidersHorizontal,
	SquarePen,
	UserPlus,
} from "lucide-react";
import { useRef, useState } from "react";
import { NewPostDialog } from "#/components/composer.tsx";
import { DeleteMenu } from "#/components/delete-menu.tsx";
import { Feed, type FeedDisplay } from "#/components/feed.tsx";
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
	const [display, setDisplay] = useState<FeedDisplay>({
		groupByDay: false,
	});
	const workspace = data?.id === initial.id ? data : initial;
	if (channel && !workspace.channels.some((item) => item.id === channel.id))
		return <Navigate to="/" replace />;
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
							<ArrowLeft />
							<span className="truncate">
								{channel ? `#${channel.name}` : "Feed"}
							</span>
						</Button>
						<ChevronRight className="size-3.5 shrink-0 text-muted-foreground/60" />
						<h1 className="shrink-0 px-1 text-md font-medium">Post</h1>
					</>
				)
			}
			title={
				<>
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
			}
			actions={
				<>
					{!postId && <DisplayMenu display={display} onChange={setDisplay} />}
					{canPost && (
						<Button
							onClick={newPost}
							size="sm"
							aria-label="New post"
							className="ml-1 pr-3 pl-2.5 max-[28rem]:w-7 max-[28rem]:p-0"
						>
							<SquarePen className="min-[28rem]:hidden" />
							<Plus className="max-[28rem]:hidden" />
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
				key={workspace.id + (channel?.id ?? "")}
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
							<SquarePen className="size-4" />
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
						className="ui-row h-[34px] w-full justify-start gap-2 rounded-lg px-2 text-foreground/70 hover:bg-(--workspace-hover) [&_svg]:text-foreground/50"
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
