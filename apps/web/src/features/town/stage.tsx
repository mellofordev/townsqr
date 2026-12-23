import { MicrophoneSlashIcon } from "@phosphor-icons/react";
import type { Participant, VideoSource } from "@townsqr/contract/realtime";
import { useEffect, useRef } from "react";
import { Avatar } from "#/components/avatar.tsx";
import type { Call } from "#/features/town/use-call.ts";
import { cn } from "#/lib/utils.ts";

export function Stage({
	call,
	large = false,
}: {
	call: Call;
	large?: boolean;
}) {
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
						large &&
							screens.length > 1 &&
							"auto-rows-[minmax(10rem,1fr)] sm:grid-cols-2",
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
					!large && "contents",
					large && screens.length > 0 && "flex gap-2 overflow-x-auto",
					large &&
						!screens.length &&
						"grid min-h-0 auto-rows-[minmax(8rem,1fr)] gap-2 overflow-y-auto",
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
								: cn(
										"shrink-0",
										(video || large) && "aspect-video h-[min(20dvh,9rem)]",
									)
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
	const remoteTrack = peer[source]
		? call.video?.remote.get(peer.id)?.[source]
		: undefined;
	const track = local ? call.video?.local[source] : remoteTrack;
	const name = local ? "You" : peer.name;
	const screenName = local ? "Your screen" : `${peer.name}’s screen`;
	const label = screen ? screenName : name;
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
