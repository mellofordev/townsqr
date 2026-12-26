import { type ReactNode, useEffect, useState } from "react";
import {
	ArrowsInIcon,
	ArrowsOutIcon,
	MicrophoneIcon,
	MicrophoneSlashIcon,
	MonitorArrowUpIcon,
	PhoneDisconnectIcon,
	SpeakerHighIcon,
	VideoCameraIcon,
	VideoCameraSlashIcon,
} from "#/components/icons.tsx";
import { Button } from "#/components/ui/button.tsx";
import {
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from "#/components/ui/tooltip.tsx";
import type { Call } from "#/features/town/use-call.ts";
import { cn } from "#/lib/utils.ts";

type Size = "sm" | "md";

const sizes = {
	sm: "size-8 [&_svg]:size-4",
	md: "size-10 [&_svg]:size-5",
} as const;

export function Control({
	label,
	children,
	onClick,
	tone = "idle",
	size = "md",
	disabled,
	className,
}: {
	label: string;
	children: ReactNode;
	onClick: () => void;
	tone?: "idle" | "on" | "alert";
	size?: Size;
	disabled?: boolean;
	className?: string;
}) {
	return (
		<Tooltip>
			<TooltipTrigger
				render={
					<Button
						variant="ghost"
						aria-label={label}
						aria-pressed={tone === "idle" ? undefined : true}
						disabled={disabled}
						className={cn(
							"rounded-full",
							sizes[size],
							tone === "idle" &&
								"bg-foreground/[0.06] hover:bg-foreground/[0.1]",
							tone === "on" &&
								"bg-foreground text-background hover:bg-foreground/85 hover:text-background",
							tone === "alert" &&
								"bg-destructive/12 text-destructive hover:bg-destructive/20 hover:text-destructive dark:bg-destructive/20",
							className,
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

export function MuteControl({ call, size }: { call: Call; size?: Size }) {
	return (
		<Control
			label={call.muted ? "Unmute" : "Mute"}
			tone={call.muted ? "alert" : "idle"}
			size={size}
			onClick={call.toggleMute}
		>
			{call.muted ? (
				<MicrophoneSlashIcon weight="bold" />
			) : (
				<MicrophoneIcon weight="bold" />
			)}
		</Control>
	);
}

export function MediaControls({ call }: { call: Call }) {
	const camera = !!call.video?.local.camera;
	const screen = !!call.video?.local.screen;
	const canShare =
		typeof navigator.mediaDevices?.getDisplayMedia === "function";
	return (
		<>
			<MuteControl call={call} />
			<Control
				label={camera ? "Turn off camera" : "Turn on camera"}
				tone={camera ? "on" : "idle"}
				disabled={call.video?.pending.has("camera")}
				onClick={() => void call.toggleVideo("camera")}
			>
				{camera ? (
					<VideoCameraIcon weight="fill" />
				) : (
					<VideoCameraSlashIcon weight="bold" />
				)}
			</Control>
			{canShare && (
				<Control
					label={screen ? "Stop sharing" : "Share screen"}
					tone={screen ? "on" : "idle"}
					disabled={call.video?.pending.has("screen")}
					onClick={() => void call.toggleVideo("screen")}
				>
					<MonitorArrowUpIcon weight={screen ? "fill" : "bold"} />
				</Control>
			)}
		</>
	);
}

export function ExpandControl({ call }: { call: Call }) {
	const label = call.expanded ? "Exit full screen" : "Full screen";
	return (
		<Control
			label={label}
			size="sm"
			className="bg-transparent text-muted-foreground hover:text-foreground"
			onClick={() => call.setExpanded(!call.expanded)}
		>
			{call.expanded ? <ArrowsInIcon /> : <ArrowsOutIcon />}
		</Control>
	);
}

export function LeaveControl({
	call,
	compact,
	className,
}: {
	call: Call;
	compact?: boolean;
	className?: string;
}) {
	return (
		<Button
			variant="destructive"
			aria-label="Leave Town"
			onClick={call.leave}
			className={cn(
				"rounded-full bg-destructive text-white hover:bg-destructive/90 hover:text-white dark:bg-destructive dark:hover:bg-destructive/90 [&_svg]:size-4.5",
				compact ? "size-8 p-0" : "h-10 px-4",
				className,
			)}
		>
			<PhoneDisconnectIcon weight="fill" />
			{!compact && <span>Leave</span>}
		</Button>
	);
}

export function AudioPrompt({ call }: { call: Call }) {
	if (!call.blocked) return null;
	return (
		<Button variant="secondary" className="mb-2 w-full" onClick={call.play}>
			<SpeakerHighIcon />
			Your browser paused audio. Tap to hear the Town.
		</Button>
	);
}

export function LiveDot({ className }: { className?: string }) {
	return (
		<span
			className={cn(
				"ui-live-dot size-2 shrink-0 rounded-full bg-emerald-500",
				className,
			)}
		/>
	);
}

export function TownBars({ className }: { className?: string }) {
	return (
		<span
			aria-hidden="true"
			className={cn(
				"ui-town-bars flex h-4 items-end gap-[3px] text-emerald-600 dark:text-emerald-400",
				className,
			)}
		>
			<span className="h-full w-[3px] rounded-full bg-current" />
			<span className="h-full w-[3px] rounded-full bg-current" />
			<span className="h-full w-[3px] rounded-full bg-current" />
			<span className="h-full w-[3px] rounded-full bg-current" />
		</span>
	);
}

function format(seconds: number) {
	const h = Math.floor(seconds / 3600);
	const m = Math.floor((seconds % 3600) / 60);
	const s = String(seconds % 60).padStart(2, "0");
	return h ? `${h}:${String(m).padStart(2, "0")}:${s}` : `${m}:${s}`;
}

export function Elapsed({ since }: { since: Date }) {
	const [now, setNow] = useState(() => Date.now());
	useEffect(() => {
		const timer = setInterval(() => setNow(Date.now()), 1000);
		return () => clearInterval(timer);
	}, []);
	const seconds = Math.max(0, Math.floor((now - since.getTime()) / 1000));
	return (
		<time className="tabular-nums" dateTime={`PT${seconds}S`}>
			{format(seconds)}
		</time>
	);
}
