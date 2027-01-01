import type { ChannelId, PostId } from "@townsqr/contract/model";
import type { TownStatus, TownSummary } from "@townsqr/contract/posts";
import { callLimit, type LiveTown } from "@townsqr/contract/realtime";
import type { Channel, Workspace } from "@townsqr/contract/workspace";
import { useContext, useEffect, useRef } from "react";
import { Avatar } from "#/components/avatar.tsx";
import { TownIcon } from "#/components/icons.tsx";
import { Button } from "#/components/ui/button.tsx";
import {
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from "#/components/ui/tooltip.tsx";
import {
	AudioPrompt,
	Elapsed,
	ExpandControl,
	LeaveControl,
	MediaControls,
} from "#/features/town/controls.tsx";
import { RingControl } from "#/features/town/ring.tsx";
import { Stage } from "#/features/town/stage.tsx";
import { townStatus } from "#/features/town/town-bar.tsx";
import { TownMark, townState } from "#/features/town/town-mark.tsx";
import { type Call, CallContext } from "#/features/town/use-call.ts";
import { cn } from "#/lib/utils.ts";

type TownAction =
	| { mode: "composer"; town?: LiveTown | null }
	| { mode: "header"; town: LiveTown };

function townAction(name: string, here: boolean, full: boolean, live: boolean) {
	if (here) return { label: "Open Town", hint: "Go to your Town" };
	if (full) return { label: "Town full", hint: "This Town is full." };
	if (live)
		return {
			label: "Join Town",
			hint: `Join #${name} with your microphone on`,
		};
	return {
		label: "Start Town",
		hint: `Post a Town invitation to #${name} with your microphone on. Your draft stays here.`,
	};
}

export function TownButton({
	channel,
	town,
	mode,
	disabled,
	onAction,
}: TownAction & {
	channel: Channel;
	disabled?: boolean;
	onAction?: () => void;
}) {
	const call = useContext(CallContext);
	if (!call) return null;
	const here = call.channel?.id === channel.id;
	const other = call.channel && !here;
	const full = !here && town && town.count >= callLimit;
	const action = townAction(channel.name, here, !!full, !!town);
	const { label } = action;
	const hint = other
		? `Leave the Town in #${call.channel?.name} first.`
		: action.hint;
	return (
		<Tooltip>
			<TooltipTrigger
				render={
					<Button
						type="button"
						size="sm"
						variant={mode === "header" ? "outline" : "ghost"}
						className={cn(
							mode === "composer" && "text-foreground",
							mode === "header" && "text-emerald-700 dark:text-emerald-400",
							(other || full) && "opacity-60",
						)}
						aria-label={
							mode === "header"
								? `${label} in #${channel.name}, ${town.count} connected`
								: label
						}
						aria-disabled={!!(other || full)}
						disabled={disabled}
						onClick={() => {
							if (other || full) return;
							if (here) {
								if (!call.reveal()) call.setExpanded(true);
							} else call.join(channel, town?.postId);
							onAction?.();
						}}
					/>
				}
			>
				<TownIcon />
				{mode === "header" ? (
					<>
						<span className="max-[36rem]:hidden">Town</span>
						<span className="tabular-nums">{town.count}</span>
					</>
				) : (
					label
				)}
			</TooltipTrigger>
			<TooltipContent className="max-w-64 text-center text-wrap">
				{hint}
			</TooltipContent>
		</Tooltip>
	);
}

function lasted(ms: number) {
	const minutes = Math.round(ms / 60_000);
	if (minutes < 60) return `${minutes} min`;
	const hours = Math.floor(minutes / 60);
	const rest = minutes % 60;
	return rest ? `${hours} h ${rest} min` : `${hours} h`;
}

function worthSummary(summary: TownSummary) {
	return summary.duration >= 60_000 && summary.people.length >= 2;
}

function TownRecap({ summary }: { summary: TownSummary }) {
	const names = summary.people.map((person) => person.name);
	return (
		<p
			title={names.join(", ")}
			className="mt-1.5 inline-flex max-w-full items-center gap-2 rounded-full bg-foreground/[0.04] py-1 pr-3 pl-1 text-sm text-muted-foreground"
		>
			<span className="flex shrink-0 -space-x-1.5">
				{summary.people.slice(0, 3).map((person) => (
					<Avatar
						key={person.memberId}
						name={person.name}
						image={person.image}
						small
						className="ring-2 ring-(--feed)"
					/>
				))}
			</span>
			<span className="truncate">
				Town lasted {lasted(summary.duration)} with{" "}
				{people(summary.people.length)}
			</span>
		</p>
	);
}

function people(count: number) {
	return count === 1 ? "1 person" : `${count} people`;
}

export function TownMessage({
	workspace,
	channelId,
	postId,
	town,
	since,
}: {
	workspace: Workspace;
	channelId: ChannelId;
	postId: PostId;
	town: TownStatus;
	since: Date;
}) {
	const channel = workspace.channels.find((item) => item.id === channelId);
	const call = useContext(CallContext);
	if (!channel || !call) return null;
	if (call.postId === postId)
		return (
			<LiveRoom
				workspace={workspace}
				call={call}
				channel={channel}
				since={since}
			/>
		);
	if (town.status === "ended" && town.summary && worthSummary(town.summary))
		return <TownRecap summary={town.summary} />;
	if (town.status !== "live")
		return (
			<div className="relative z-10 mt-3 inline-flex max-w-full items-center gap-3 rounded-2xl border py-2.5 pr-4 pl-3.5">
				<TownIcon
					className={cn(
						"mx-0.5 size-7 shrink-0",
						town.status === "unavailable"
							? "text-amber-600 dark:text-amber-400"
							: "text-muted-foreground",
					)}
				/>
				<span className="min-w-0 leading-tight">
					<span className="block truncate text-sm font-medium">
						{town.status === "unavailable"
							? "Town status unavailable"
							: "Town ended"}
					</span>
					<span className="block truncate text-xs text-muted-foreground">
						{town.status === "unavailable"
							? "Refresh to check if it’s still live"
							: "The voice room has closed"}
					</span>
				</span>
			</div>
		);
	return (
		<JoinCard
			call={call}
			channel={channel}
			postId={postId}
			count={town.count}
			since={since}
		/>
	);
}

function JoinCard({
	call,
	channel,
	postId,
	count,
	since,
}: {
	call: Call;
	channel: Channel;
	postId: PostId;
	count: number;
	since: Date;
}) {
	const joining = call.channel?.id === channel.id;
	const other = call.channel && !joining;
	const full = count >= callLimit;
	let note = "Your mic will be on and your camera off.";
	if (joining) note = "Connecting your microphone…";
	else if (other) note = `Leave the Town in #${call.channel?.name} to join.`;
	else if (full) note = "This Town is full.";
	return (
		<div className="relative z-10 mt-2 flex max-w-md items-center gap-3 rounded-2xl border bg-card p-3">
			<TownMark
				state={joining ? "connecting" : "active"}
				className="mx-0.5 size-9 [--ring-stroke:1.75px]"
			/>
			<div className="min-w-0 flex-1">
				<p className="flex items-baseline gap-2 text-sm">
					<span className="font-medium">Town is live</span>
					<span className="truncate text-xs text-muted-foreground">
						{people(count)} · <Elapsed since={since} />
					</span>
				</p>
				<p className="text-xs text-pretty text-muted-foreground">{note}</p>
			</div>
			{joining ? (
				<Button variant="secondary" onClick={call.leave}>
					Cancel
				</Button>
			) : (
				<Button
					disabled={!!other || full}
					onClick={() => call.join(channel, postId)}
				>
					Join
				</Button>
			)}
		</div>
	);
}

function LiveRoom({
	workspace,
	call,
	channel,
	since,
}: {
	workspace: Workspace;
	call: Call;
	channel: Channel;
	since: Date;
}) {
	const ref = useRef<HTMLDivElement>(null);
	const { trackCard } = call;
	useEffect(() => {
		const element = ref.current;
		if (!element) return;
		const observer = new IntersectionObserver(
			([entry]) => trackCard(element, !!entry?.isIntersecting),
			{ rootMargin: "-56px 0px -24px 0px", threshold: 0.35 },
		);
		observer.observe(element);
		return () => {
			observer.disconnect();
			trackCard(element, null);
		};
	}, [trackCard]);
	return (
		<section
			ref={ref}
			aria-label={`Town in #${channel.name}`}
			className="relative z-10 mt-2 max-w-xl rounded-2xl border bg-card p-2.5"
		>
			<header className="flex items-center gap-2 pb-2.5 pl-1.5">
				<TownMark state={townState(call)} className="size-6" />
				<p className="text-sm font-medium">Town</p>
				<p className="min-w-0 truncate text-xs text-muted-foreground">
					<Elapsed since={since} /> · {townStatus(call)}
				</p>
				<span className="ml-auto">
					<ExpandControl call={call} />
				</span>
			</header>
			<AudioPrompt call={call} />
			{call.expanded ? (
				<p className="grid h-24 place-items-center rounded-2xl bg-foreground/[0.04] text-sm text-muted-foreground">
					Town is open in full screen
				</p>
			) : (
				<Stage call={call} />
			)}
			<footer className="mt-2.5 flex items-center gap-1.5">
				<MediaControls call={call} />
				<RingControl workspace={workspace} call={call} />
				<LeaveControl call={call} className="ml-auto" />
			</footer>
		</section>
	);
}
