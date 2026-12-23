import {
	ArrowsInIcon,
	ArrowsOutIcon,
	CaretDownIcon,
	CaretUpIcon,
	MicrophoneIcon,
	MicrophoneSlashIcon,
	MonitorArrowUpIcon,
	PhoneDisconnectIcon,
	SpeakerHighIcon,
	StopIcon,
	VideoCameraIcon,
	VideoCameraSlashIcon,
	WaveformIcon,
} from "@phosphor-icons/react";
import { Link } from "@tanstack/react-router";
import type { Workspace } from "@townsqr/contract/workspace";
import { type ReactNode, useContext } from "react";
import { Button } from "#/components/ui/button.tsx";
import { Dialog, DialogContent, DialogTitle } from "#/components/ui/dialog.tsx";
import {
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from "#/components/ui/tooltip.tsx";
import { Stage } from "#/features/town/stage.tsx";
import { type Call, CallContext } from "#/features/town/use-call.ts";
import { channelLink } from "#/lib/links.ts";
import { cn } from "#/lib/utils.ts";

function townStatus(call: Call) {
	if (!call.self) return "Connecting…";
	if (call.video?.local.screen) return "Sharing screen";
	if (call.peers.length === 1) return "Waiting for others";
	return `${call.peers.length} in Town`;
}

export function TownDock({ workspace }: { workspace: Workspace }) {
	const call = useContext(CallContext);
	if (!call?.channel) return null;
	const channel = workspace.channels.find((c) => c.id === call.channel?.id);
	const name = channel?.name ?? call.channel?.name;
	return (
		<section
			aria-label="Town"
			className="shrink-0 border-t bg-(--workspace) px-2 pt-2 pb-[max(.5rem,env(safe-area-inset-bottom))] text-sm md:mr-2 md:border-none md:px-0 md:pt-0"
		>
			{!call.expanded && <AudioPrompt call={call} />}
			{!call.compact && !call.expanded && call.self && <Stage call={call} />}
			<div className="flex min-w-0 flex-wrap items-center gap-1 rounded-xl bg-popover p-1.5 pl-3 shadow-[0_0_0_1px_var(--panel-ring)]">
				<WaveformIcon
					weight="bold"
					className="mr-1 size-5 shrink-0 text-emerald-700 dark:text-emerald-400"
				/>
				<div className="mr-auto min-w-0 flex-[1_1_5rem] leading-tight">
					{channel ? (
						<Link
							{...channelLink(workspace.slug, channel.slug)}
							className="block w-fit max-w-full truncate rounded-sm font-semibold hover:underline"
						>
							#{name}
						</Link>
					) : (
						<span className="block truncate font-semibold">#{name}</span>
					)}
					<p
						className="truncate text-xs text-muted-foreground"
						aria-live="polite"
					>
						{townStatus(call)}
					</p>
				</div>
				{call.self ? (
					<>
						<Control
							label={call.compact ? "Show participants" : "Hide participants"}
							onClick={() => call.setCompact(!call.compact)}
						>
							{call.compact ? <CaretUpIcon /> : <CaretDownIcon />}
						</Control>
						<Controls call={call} />
					</>
				) : (
					<Button variant="secondary" onClick={call.leave}>
						Cancel
					</Button>
				)}
			</div>
			<Dialog open={call.expanded} onOpenChange={call.setExpanded}>
				<DialogContent
					showCloseButton={false}
					className="flex h-[min(90dvh,56rem)] flex-col gap-3 overflow-hidden p-3 sm:max-w-[min(95vw,80rem)] sm:p-4"
				>
					<DialogTitle className="flex items-center gap-2 truncate">
						<WaveformIcon
							className="size-5 shrink-0 text-emerald-700 dark:text-emerald-400"
							weight="bold"
						/>
						<span className="truncate">Town in #{name}</span>
					</DialogTitle>
					<Stage call={call} large />
					<AudioPrompt call={call} />
					<div className="flex flex-wrap items-center justify-center gap-1.5">
						<Controls call={call} large />
					</div>
				</DialogContent>
			</Dialog>
		</section>
	);
}

function AudioPrompt({ call }: { call: Call }) {
	if (!call.blocked) return null;
	return (
		<Button className="mb-2" variant="secondary" onClick={call.play}>
			<SpeakerHighIcon />
			Play audio
		</Button>
	);
}

function Control({
	label,
	children,
	onClick,
	active,
	disabled,
}: {
	label: string;
	children: ReactNode;
	onClick: () => void;
	active?: boolean;
	disabled?: boolean;
}) {
	return (
		<Tooltip>
			<TooltipTrigger
				render={
					<Button
						variant={active === undefined ? "ghost" : "secondary"}
						size="icon"
						aria-label={label}
						disabled={disabled}
						className={cn(
							"pointer-coarse:size-9 [&_svg]:size-[18px]",
							active && "bg-emerald-700 text-white hover:bg-emerald-800",
						)}
						onClick={onClick}
					/>
				}
			>
				{children}
			</TooltipTrigger>
			<TooltipContent>{label}</TooltipContent>
		</Tooltip>
	);
}

function Controls({ call, large }: { call: Call; large?: boolean }) {
	const camera = !!call.video?.local.camera;
	const screen = !!call.video?.local.screen;
	const canShare =
		typeof navigator.mediaDevices?.getDisplayMedia === "function";
	return (
		<>
			<Control
				label={call.muted ? "Unmute" : "Mute"}
				active={false}
				onClick={call.toggleMute}
			>
				{call.muted ? (
					<MicrophoneSlashIcon className="text-destructive" />
				) : (
					<MicrophoneIcon />
				)}
			</Control>
			<Control
				label={camera ? "Turn off camera" : "Turn on camera"}
				active={camera}
				disabled={call.video?.pending.has("camera")}
				onClick={() => {
					call.setCompact(false);
					void call.toggleVideo("camera");
				}}
			>
				{camera ? <VideoCameraIcon weight="fill" /> : <VideoCameraSlashIcon />}
			</Control>
			{canShare && (
				<Control
					label={screen ? "Stop sharing" : "Share screen"}
					active={screen}
					disabled={call.video?.pending.has("screen")}
					onClick={() => {
						call.setCompact(false);
						void call.toggleVideo("screen");
					}}
				>
					{screen ? <StopIcon weight="fill" /> : <MonitorArrowUpIcon />}
				</Control>
			)}
			<Control
				label={large ? "Minimize Town" : "Expand Town"}
				onClick={() => call.setExpanded(!large)}
			>
				{large ? <ArrowsInIcon /> : <ArrowsOutIcon />}
			</Control>
			<Button
				variant="destructive"
				aria-label="Leave Town"
				onClick={call.leave}
				className="px-2.5 pointer-coarse:h-9 sm:px-3"
			>
				<PhoneDisconnectIcon weight="fill" />
				<span className="max-sm:sr-only">Leave</span>
			</Button>
		</>
	);
}
