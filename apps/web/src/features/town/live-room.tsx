import { WaveformIcon } from "@phosphor-icons/react";
import type { ChannelId, PostId } from "@townsqr/contract/model";
import type { TownStatus } from "@townsqr/contract/posts";
import { callLimit, type LiveTown } from "@townsqr/contract/realtime";
import type { Channel, Workspace } from "@townsqr/contract/workspace";
import { useContext } from "react";
import { Button } from "#/components/ui/button.tsx";
import {
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from "#/components/ui/tooltip.tsx";
import { CallContext } from "#/features/town/use-call.ts";
import { cn } from "#/lib/utils.ts";

type TownAction =
	| { mode: "composer"; town?: LiveTown | null }
	| { mode: "header" | "message"; town: LiveTown };

const townVariants = {
	message: "default",
	header: "outline",
	composer: "ghost",
} as const;

function townAction(name: string, here: boolean, full: boolean, live: boolean) {
	if (here) return { label: "Open Town", hint: "Show your Town" };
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
						variant={townVariants[mode]}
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
							if (here) call.setExpanded(true);
							else call.join(channel, town?.postId);
							onAction?.();
						}}
					/>
				}
			>
				{mode !== "message" && <WaveformIcon weight="bold" />}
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

export function TownMessage({
	workspace,
	channelId,
	postId,
	town,
}: {
	workspace: Workspace;
	channelId: ChannelId;
	postId: PostId;
	town: TownStatus;
}) {
	const channel = workspace.channels.find((item) => item.id === channelId);
	const call = useContext(CallContext);
	if (!channel) return null;
	const other = call?.channel && call.channel.id !== channel.id;
	if (town.status !== "live")
		return (
			<p className="mt-1 flex items-center gap-1.5 text-sm text-muted-foreground">
				<WaveformIcon size={16} />{" "}
				{town.status === "unavailable"
					? "Town status unavailable"
					: "Town ended"}
			</p>
		);
	return (
		<div className="mt-2 flex max-w-sm flex-wrap items-center gap-2.5 rounded-xl border bg-(--workspace) p-2.5 sm:gap-3 sm:p-3">
			<span className="grid size-9 shrink-0 place-items-center rounded-full bg-emerald-600/10 text-emerald-700 dark:text-emerald-400">
				<WaveformIcon size={21} weight="bold" />
			</span>
			<div className="min-w-0 flex-1">
				<p className="text-md font-semibold">Town is live</p>
				<p className="text-xs text-muted-foreground">
					{town.count === 1 ? "1 person" : `${town.count} people`} here
				</p>
			</div>
			<div className="relative z-10">
				<TownButton
					channel={channel}
					town={{ postId, count: town.count }}
					mode="message"
				/>
			</div>
			{other && (
				<p className="w-full truncate text-xs text-muted-foreground">
					Leave the Town in #{call.channel?.name} to join this one.
				</p>
			)}
		</div>
	);
}
