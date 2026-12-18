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
	XIcon,
} from "@phosphor-icons/react";
import { Link } from "@tanstack/react-router";
import { type ReactNode, useContext, useEffect, useRef } from "react";
import { Avatar } from "#/components/avatar.tsx";
import { Button } from "#/components/ui/button.tsx";
import { Dialog, DialogContent, DialogTitle } from "#/components/ui/dialog.tsx";
import {
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from "#/components/ui/tooltip.tsx";
import { type Call, CallContext } from "#/hooks/use-call.ts";
import type { Participant, VideoSource } from "#/lib/realtime.ts";
import { cn } from "#/lib/utils.ts";
import type { Workspace } from "#/lib/workspace.ts";

export function TownDock({ workspace }: { workspace: Workspace }) {
	const call = useContext(CallContext);
	if (!call || (!call.channel && !call.error)) return null;
	const channel = workspace.channels.find((c) => c.id === call.channel?.id);
	const name = channel?.name ?? call.channel?.name;
	return (
		<section
			aria-label="Town"
			className="shrink-0 border-t bg-(--workspace) px-2 pt-2 pb-[max(.5rem,env(safe-area-inset-bottom))] text-sm md:mr-2 md:border-none md:px-0 md:pt-0"
		>
			{!call.expanded && <Feedback call={call} />}
			{call.channel && (
				<>
					{!call.compact && !call.expanded && call.self && (
						<Stage call={call} />
					)}
					<div className="flex min-w-0 flex-wrap items-center gap-1 rounded-xl bg-popover p-1.5 pl-3 shadow-[0_0_0_1px_var(--panel-ring)]">
						<WaveformIcon
							weight="bold"
							className="mr-1 size-5 shrink-0 text-emerald-700 dark:text-emerald-400"
						/>
						<div className="mr-auto min-w-0 flex-[1_1_5rem] leading-tight">
							{channel ? (
								<Link
									to="/channels/$channelId"
									params={{ channelId: channel.slug }}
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
								{!call.self
									? "Connecting…"
									: call.video?.local.screen
										? "Sharing screen"
										: call.peers.length === 1
											? "Waiting for others"
											: `${call.peers.length} in Town`}
							</p>
						</div>
						{call.self ? (
							<>
								<Control
									label={
										call.compact ? "Show participants" : "Hide participants"
									}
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
							<Feedback call={call} />
							<div className="flex flex-wrap items-center justify-center gap-1.5">
								<Controls call={call} large />
							</div>
						</DialogContent>
					</Dialog>
				</>
			)}
		</section>
	);
}

function Feedback({ call }: { call: Call }) {
	return (
		<>
			{call.error && (
				<div className="mb-1 flex items-center gap-2 px-2">
					<p role="alert" className="flex-1 text-destructive">
						{call.error}
					</p>
					<Button
						variant="ghost"
						size="icon-sm"
						aria-label="Dismiss"
						onClick={call.dismissError}
					>
						<XIcon />
					</Button>
				</div>
			)}
			{call.blocked && (
				<Button className="mb-2" variant="secondary" onClick={call.play}>
					<SpeakerHighIcon />
					Play audio
				</Button>
			)}
		</>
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

function Stage({ call, large = false }: { call: Call; large?: boolean }) {
	const screens = call.peers.filter((p) => p.screen);
	const video = screens.length > 0 || call.peers.some((p) => p.camera);
	const size = large
		? "grid min-h-0 flex-1 gap-2 overflow-auto"
		: "mb-2 flex gap-1.5 overflow-x-auto";
	return (
		<div
			className={cn(
				size,
				large &&
					(screens.length ? "grid-rows-[minmax(0,1fr)_auto]" : "auto-rows-fr"),
			)}
		>
			{screens.length > 0 && (
				<div
					className={cn(
						large ? "grid min-h-0 gap-2 overflow-auto" : "contents",
						large && screens.length > 1 && "auto-rows-fr sm:grid-cols-2",
					)}
				>
					{screens.map((peer) => (
						<Tile
							key={peer.id}
							peer={peer}
							source="screen"
							call={call}
							className={
								large ? "min-h-0" : "aspect-video h-[min(20dvh,9rem)] shrink-0"
							}
						/>
					))}
				</div>
			)}
			<div
				className={cn(
					!large
						? "contents"
						: screens.length
							? "flex gap-2 overflow-x-auto"
							: "grid min-h-0 auto-rows-fr gap-2",
					large && !screens.length && call.peers.length > 1 && "sm:grid-cols-2",
					large &&
						!screens.length &&
						call.peers.length > 4 &&
						"grid-cols-2 lg:grid-cols-3",
				)}
			>
				{call.peers.map((peer) => (
					<Tile
						key={peer.id}
						peer={peer}
						source="camera"
						call={call}
						className={
							large && !screens.length
								? "min-h-0"
								: video || large
									? "aspect-video h-[min(20dvh,9rem)] shrink-0"
									: "shrink-0"
						}
						audioOnly={!large && !video}
					/>
				))}
			</div>
		</div>
	);
}

function Tile({
	peer,
	source,
	call,
	className,
	audioOnly,
}: {
	peer: Participant;
	source: VideoSource;
	call: Call;
	className: string;
	audioOnly?: boolean;
}) {
	const local = peer.id === call.self;
	const screen = source === "screen";
	const track = local
		? call.video?.local[source]
		: peer[source]
			? call.video?.remote.get(peer.id)?.[source]
			: undefined;
	const label = screen
		? local
			? "Your screen"
			: `${peer.name}’s screen`
		: local
			? "You"
			: peer.name;
	const muted = !screen && (local ? call.muted : peer.muted);
	return (
		<div
			className={cn(
				audioOnly
					? "flex max-w-48 items-center gap-1.5 px-1"
					: "relative grid min-w-0 place-items-center overflow-hidden rounded-xl bg-foreground/[.07]",
				track && "bg-black",
				className,
			)}
		>
			{track ? (
				<Video
					track={track}
					label={label}
					mirror={local && !screen}
					screen={screen}
				/>
			) : (
				<Avatar
					name={peer.name}
					image={peer.image}
					small={audioOnly}
					className={!audioOnly ? "size-12 text-md" : undefined}
				/>
			)}
			<div
				className={cn(
					"flex min-w-0 items-center gap-1 text-xs font-medium",
					!audioOnly &&
						"absolute bottom-2 left-2 max-w-[calc(100%-1rem)] rounded-md px-1.5 py-0.5",
					track && "bg-black/60 text-white",
				)}
			>
				{muted && (
					<>
						<MicrophoneSlashIcon className="size-3.5 shrink-0" />
						<span className="sr-only">Muted</span>
					</>
				)}
				<span className="truncate">
					{label}
					{!local && !call.video?.remote.has(peer.id) && " · Connecting…"}
				</span>
			</div>
		</div>
	);
}

function Video({
	track,
	label,
	mirror,
	screen,
}: {
	track: MediaStreamTrack;
	label: string;
	mirror: boolean;
	screen: boolean;
}) {
	const ref = useRef<HTMLVideoElement>(null);
	useEffect(() => {
		const element = ref.current;
		if (!element) return;
		element.srcObject = new MediaStream([track]);
		return () => {
			element.srcObject = null;
		};
	}, [track]);
	return (
		<video
			ref={ref}
			aria-label={label}
			autoPlay
			playsInline
			muted
			className={cn(
				"absolute inset-0 size-full",
				screen ? "object-contain" : "object-cover",
				mirror && "-scale-x-100",
			)}
		/>
	);
}
