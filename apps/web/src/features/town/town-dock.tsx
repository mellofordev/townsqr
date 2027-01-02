import type { Workspace } from "@townsqr/contract/workspace";
import { useContext, useState } from "react";
import { ChatCircleIcon, XIcon } from "#/components/icons.tsx";
import { Button } from "#/components/ui/button.tsx";
import { Dialog, DialogContent, DialogTitle } from "#/components/ui/dialog.tsx";
import { PostView } from "#/features/feed/post-view.tsx";
import {
	AudioPrompt,
	Control,
	ExpandControl,
	LeaveControl,
	MediaControls,
} from "#/features/town/controls.tsx";
import { IncomingRing, RingControl } from "#/features/town/ring.tsx";
import { Stage } from "#/features/town/stage.tsx";
import { townStatus } from "#/features/town/town-bar.tsx";
import { TownMark, townState } from "#/features/town/town-mark.tsx";
import { CallContext } from "#/features/town/use-call.ts";

export function TownDock({ workspace }: { workspace: Workspace }) {
	const call = useContext(CallContext);
	const [comments, setComments] = useState(
		() => window.matchMedia?.("(min-width: 48rem)").matches ?? false,
	);
	if (!call?.channel) return null;
	const channel = workspace.channels.find((c) => c.id === call.channel?.id);
	const name = channel?.name ?? call.channel.name;
	const postId = call.postId;
	return (
		<Dialog open={call.expanded} onOpenChange={call.setExpanded}>
			<DialogContent
				showCloseButton={false}
				className="top-0 left-0 flex h-dvh max-h-none w-screen max-w-none translate-x-0 translate-y-0 flex-col gap-0 overflow-hidden rounded-none bg-(--workspace) p-0 sm:max-w-none"
			>
				<header className="ui-header flex h-(--window-header) shrink-0 items-center gap-2 px-4 pl-[max(1rem,var(--titlebar-inset))]">
					<DialogTitle className="flex min-w-0 items-center gap-2 font-sans text-sm font-medium tracking-normal">
						<TownMark state={townState(call)} className="size-6" />
						<span className="truncate">Town in #{name}</span>
						<span className="shrink-0 text-xs font-normal text-muted-foreground max-sm:hidden">
							{townStatus(call)}
						</span>
					</DialogTitle>
					<span className="ml-auto">
						<ExpandControl call={call} />
					</span>
				</header>
				<div className="relative flex min-h-0 flex-1 gap-3 p-3 pt-0 sm:p-4 sm:pt-0">
					<div className="absolute bottom-4 left-4 z-20 w-64 [--town-card-shadow:var(--float)]">
						<IncomingRing />
					</div>
					<div className="flex min-w-0 flex-1 flex-col gap-3">
						<AudioPrompt call={call} />
						<Stage call={call} large />
						<div className="flex items-center justify-center gap-2">
							<MediaControls call={call} />
							<RingControl workspace={workspace} call={call} />
							{channel && postId && (
								<Control
									label={comments ? "Hide comments" : "Comments"}
									tone={comments ? "on" : "idle"}
									onClick={() => setComments(!comments)}
								>
									<ChatCircleIcon />
								</Control>
							)}
							<LeaveControl call={call} className="ml-2" />
						</div>
					</div>
					{comments && channel && postId && (
						<aside
							aria-label="Town comments"
							className="absolute inset-3 z-10 flex flex-col overflow-hidden rounded-2xl bg-(--feed) shadow-(--float) md:static md:w-96 md:shrink-0 md:shadow-none"
						>
							<div className="flex items-center justify-between pt-3 pr-2 pl-5">
								<h2 className="text-sm font-medium">Comments</h2>
								<Button
									variant="ghost"
									size="icon-sm"
									aria-label="Close comments"
									className="text-muted-foreground"
									onClick={() => setComments(false)}
								>
									<XIcon />
								</Button>
							</div>
							<div className="relative flex min-h-0 flex-1 flex-col">
								<PostView
									workspace={workspace}
									channel={channel}
									postId={postId}
									commentsOnly
								/>
							</div>
						</aside>
					)}
				</div>
			</DialogContent>
		</Dialog>
	);
}
