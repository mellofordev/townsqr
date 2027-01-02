import { type ReactNode, useEffect, useState } from "react";
import {
	ArrowsInIcon,
	ArrowsOutIcon,
	MicrophoneIcon,
	MicrophoneSlashIcon,
	MonitorArrowUpIcon,
	PhoneIcon,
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
	quiet = false,
	disabled,
	className,
}: {
	label: string;
	children: ReactNode;
	onClick: () => void;
	tone?: "idle" | "on" | "alert";
	size?: Size;
	quiet?: boolean;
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
								(quiet
									? "text-muted-foreground"
									: "bg-foreground/[0.06] hover:bg-foreground/[0.1]"),
							tone === "on" &&
								"bg-foreground text-background hover:bg-foreground/85 hover:text-background",
							tone === "alert" &&
								"text-destructive hover:bg-destructive/15 hover:text-destructive",
							tone === "alert" && !quiet && "bg-destructive/10",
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

export function MuteControl({
	call,
	size,
	quiet,
}: {
	call: Call;
	size?: Size;
	quiet?: boolean;
}) {
	return (
		<Control
			label={call.muted ? "Unmute" : "Mute"}
			tone={call.muted ? "alert" : "idle"}
			size={size}
			quiet={quiet}
			onClick={call.toggleMute}
		>
			{call.muted ? <MicrophoneSlashIcon /> : <MicrophoneIcon />}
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
				{camera ? <VideoCameraIcon /> : <VideoCameraSlashIcon />}
			</Control>
			{canShare && (
				<Control
					label={screen ? "Stop sharing" : "Share screen"}
					tone={screen ? "on" : "idle"}
					disabled={call.video?.pending.has("screen")}
					onClick={() => void call.toggleVideo("screen")}
				>
					<MonitorArrowUpIcon />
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
			quiet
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
	const icon = <PhoneIcon weight="fill" className="rotate-[135deg]" />;
	if (compact)
		return (
			<Control
				label="Leave Town"
				size="sm"
				quiet
				className="hover:bg-destructive/15 hover:text-destructive"
				onClick={call.leave}
			>
				{icon}
			</Control>
		);
	return (
		<Button
			variant="ghost"
			aria-label="Leave Town"
			onClick={call.leave}
			className={cn(
				"h-10 bg-red-600 px-4 text-white hover:bg-red-700 hover:text-white",
				className,
			)}
		>
			{icon}
			Leave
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
