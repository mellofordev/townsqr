import { useNavigate } from "@tanstack/react-router";
import type { Workspace } from "@townsqr/contract/workspace";
import { useContext, useState } from "react";
import { Avatar } from "#/components/avatar.tsx";
import { ChatCircleIcon, XIcon } from "#/components/icons.tsx";
import { Button } from "#/components/ui/button.tsx";
import { Dialog, DialogContent, DialogTitle } from "#/components/ui/dialog.tsx";
import { PostView } from "#/features/feed/post-view.tsx";
import {
	AudioPrompt,
	Control,
	ExpandControl,
	LeaveControl,
	LiveDot,
	MediaControls,
	MuteControl,
	TownBars,
} from "#/features/town/controls.tsx";
import { RingControl } from "#/features/town/ring.tsx";
import { Stage } from "#/features/town/stage.tsx";
import { type Call, CallContext } from "#/features/town/use-call.ts";
import { postLink } from "#/lib/links.ts";

function townStatus(call: Call) {
	if (!call.self) return "Connecting…";
	if (call.video?.local.screen) return "Sharing your screen";
	if (call.peers.length === 1) return "Waiting for others";
	return `${call.peers.length} people here`;
}

export function TownDock({ workspace }: { workspace: Workspace }) {
	const call = useContext(CallContext);
	const navigate = useNavigate();
	const [comments, setComments] = useState(
		() => window.matchMedia?.("(min-width: 48rem)").matches ?? false,
	);
	if (!call?.channel) return null;
	const channel = workspace.channels.find((c) => c.id === call.channel?.id);
	const name = channel?.name ?? call.channel.name;
	const postId = call.postId;
	const others = call.peers.filter((peer) => peer.id !== call.self);
	function open() {
		if (call?.reveal() || !postId) return;
		void navigate(postLink(workspace.slug, null, postId));
	}
	return (
		<>
			{!call.cardVisible && !call.expanded && (
				<div className="pointer-events-none absolute inset-x-0 bottom-[max(.75rem,env(safe-area-inset-bottom))] z-30 flex justify-center px-3">
					<section
						aria-label="Town"
						className="pointer-events-auto flex max-w-full min-w-0 animate-in items-center gap-1.5 rounded-full bg-popover p-1.5 shadow-(--float) ring-1 ring-(--panel-ring) duration-200 fade-in slide-in-from-bottom-2"
					>
						<button
							type="button"
							onClick={open}
							disabled={!postId}
							aria-label={`Go to the Town in #${name}`}
							className="ui-press flex min-w-0 items-center gap-2.5 rounded-full py-0.5 pr-2 pl-1 text-left outline-none hover:bg-foreground/[0.04] focus-visible:ring-2 focus-visible:ring-ring/50"
						>
							{others.length ? (
								<span className="flex -space-x-2">
									{others.slice(0, 3).map((peer) => (
										<Avatar
											key={peer.id}
											name={peer.name}
											image={peer.image}
											className="ring-2 ring-popover"
										/>
									))}
								</span>
							) : (
								<span className="grid size-8 shrink-0 place-items-center rounded-full bg-emerald-500/10">
									<TownBars className="h-3.5 gap-[2px] [&>span]:w-[2.5px]" />
								</span>
							)}
							<span className="min-w-0 leading-tight">
								<span className="flex items-center gap-1.5 text-sm font-semibold">
									<LiveDot />
									<span className="truncate">#{name}</span>
								</span>
								<span
									className="block truncate text-xs text-muted-foreground"
									aria-live="polite"
								>
									{townStatus(call)}
								</span>
							</span>
						</button>
						{call.self ? (
							<>
								<MuteControl call={call} size="sm" />
								<LeaveControl call={call} compact />
							</>
						) : (
							<Button variant="secondary" onClick={call.leave}>
								Cancel
							</Button>
						)}
					</section>
				</div>
			)}
			<Dialog open={call.expanded} onOpenChange={call.setExpanded}>
				<DialogContent
					showCloseButton={false}
					className="top-0 left-0 flex h-dvh max-h-none w-screen max-w-none translate-x-0 translate-y-0 flex-col gap-0 overflow-hidden rounded-none bg-(--workspace) p-0 sm:max-w-none"
				>
					<header className="ui-header flex items-center gap-2 px-4 pt-3 pb-1 pl-[max(1rem,var(--titlebar-inset))] sm:pr-5">
						<DialogTitle className="flex min-w-0 items-center gap-2 text-md">
							<LiveDot />
							<span className="truncate">Town in #{name}</span>
							<span className="hidden text-xs font-normal text-muted-foreground sm:inline">
								{townStatus(call)}
							</span>
						</DialogTitle>
						<span className="ml-auto">
							<ExpandControl call={call} />
						</span>
					</header>
					<div className="relative flex min-h-0 flex-1 gap-3 p-3 sm:p-4">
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
										<ChatCircleIcon weight={comments ? "fill" : "bold"} />
									</Control>
								)}
								<LeaveControl call={call} className="ml-2" />
							</div>
						</div>
						{comments && channel && postId && (
							<aside
								aria-label="Town comments"
								className="absolute inset-3 z-10 flex flex-col overflow-hidden rounded-3xl bg-(--feed) shadow-(--float) md:static md:w-96 md:shrink-0 md:shadow-none"
							>
								<div className="flex items-center justify-between pt-3 pr-2 pl-5">
									<h2 className="text-sm font-semibold">Comments</h2>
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
		</>
	);
}
