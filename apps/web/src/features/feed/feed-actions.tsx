import { useLocation, useNavigate, useRouter } from "@tanstack/react-router";
import type { PostId } from "@townsqr/contract/model";
import type { Channel, WorkspaceView } from "@townsqr/contract/workspace";
import { useContext, useRef, useState } from "react";
import {
	ArrowLeftIcon,
	CaretRightIcon,
	CheckIcon,
	NotePencilIcon,
	PlusIcon,
	SlidersHorizontalIcon,
} from "#/components/icons.tsx";
import { Button } from "#/components/ui/button.tsx";
import {
	DropdownMenu,
	DropdownMenuCheckboxItem,
	DropdownMenuContent,
	DropdownMenuTrigger,
} from "#/components/ui/dropdown-menu.tsx";
import {
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from "#/components/ui/tooltip.tsx";
import { useCompose } from "#/features/composer/compose-state.ts";
import { NewPostDialog } from "#/features/composer/new-post-dialog.tsx";
import type { FeedDisplay } from "#/features/feed/post.tsx";
import { TownButton } from "#/features/town/live-room.tsx";
import { feedLink } from "#/lib/links.ts";
import { LiveTownContext } from "#/store/room.ts";
import { useWorkspace } from "#/store/workspace.ts";

export function useFeedControls() {
	const town = useContext(LiveTownContext);
	const viewport = useRef<HTMLElement>(null);
	const { composing, setComposing } = useCompose();
	function newPost() {
		setComposing(true);
	}
	const [display, setDisplay] = useState<FeedDisplay>({
		groupByDay: false,
	});

	return {
		town,
		viewport,
		display,
		setDisplay,
		composing,
		setComposing,
		newPost,
	};
}

export function PostBreadcrumb({ channel }: { channel: Channel | null }) {
	const router = useRouter();
	const navigate = useNavigate();
	const workspace = useWorkspace();
	const fromFeed = useLocation({
		select: (location) => location.state.fromFeed,
	});
	function goBack() {
		if (fromFeed) router.history.back();
		else
			void navigate({
				...feedLink(workspace.slug, channel?.slug ?? null),
				resetScroll: false,
				replace: true,
			});
	}

	return (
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
	);
}

export function FeedActions({
	workspace,
	channel,
	postId,
	controls,
}: WorkspaceView & {
	postId?: PostId;
	controls: ReturnType<typeof useFeedControls>;
}) {
	const {
		town,
		viewport,
		display,
		setDisplay,
		composing,
		setComposing,
		newPost,
	} = controls;
	const navigate = useNavigate();
	const canPost = workspace.channels.length > 0;
	return (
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
					className="ml-1 pr-3 pl-2.5 max-[28rem]:aspect-square max-[28rem]:p-0 md:hidden"
				>
					<NotePencilIcon className="min-[28rem]:hidden" />
					<PlusIcon className="max-[28rem]:hidden" />
					<span className="max-[28rem]:hidden">New post</span>
				</Button>
			)}
			{canPost && (
				<NewPostDialog
					town={town}
					key={channel?.id ?? workspace.id}
					workspace={workspace}
					channel={channel}
					open={composing}
					onOpenChange={setComposing}
					onPosted={() => {
						if (postId)
							void navigate({
								...feedLink(workspace.slug, channel?.slug ?? null),
								replace: true,
							});
						viewport.current?.scrollTo({ top: 0 });
					}}
				/>
			)}
		</>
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
