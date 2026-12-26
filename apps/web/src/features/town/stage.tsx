import type { Participant, VideoSource } from "@townsqr/contract/realtime";
import { type CSSProperties, useEffect, useRef } from "react";
import { Avatar } from "#/components/avatar.tsx";
import { MicrophoneSlashIcon, UserPlusIcon } from "#/components/icons.tsx";
import type { Call } from "#/features/town/use-call.ts";
import { cn } from "#/lib/utils.ts";

function hue(name: string) {
	let total = 0;
	for (const char of name) total = (total * 31 + char.charCodeAt(0)) % 360;
	return total;
}

function columns(count: number, large: boolean) {
	if (count <= 1) return "grid-cols-1";
	if (count <= 4) return "grid-cols-2";
	return large ? "grid-cols-2 sm:grid-cols-3 lg:grid-cols-4" : "grid-cols-3";
}

export function Stage({
	call,
	large = false,
}: {
	call: Call;
	large?: boolean;
}) {
	const screens = call.peers.filter((p) => p.screen);
	const alone = call.peers.length === 1 && !screens.length;
	const people = call.peers.length + (alone ? 1 : 0);
	const tile = large ? "min-h-0" : "aspect-[4/3]";
	if (screens.length)
		return (
			<div
				className={cn(
					"grid gap-2",
					large && "min-h-0 flex-1 grid-rows-[minmax(0,1fr)_auto]",
				)}
			>
				<div
					className={cn(
						"grid gap-2",
						large && "min-h-0",
						screens.length > 1 && "sm:grid-cols-2",
					)}
				>
					{screens.map((peer) => (
						<Tile
							key={peer.id}
							peer={peer}
							source="screen"
							call={call}
							className={large ? "min-h-0" : "aspect-video"}
						/>
					))}
				</div>
				<div className="flex gap-2 overflow-x-auto">
					{call.peers.map((peer) => (
						<Tile
							key={peer.id}
							peer={peer}
							source="camera"
							call={call}
							small
							className="aspect-[4/3] w-28 shrink-0 sm:w-36"
						/>
					))}
				</div>
			</div>
		);
	return (
		<div
			className={cn(
				"grid gap-2",
				columns(people, large),
				large && "min-h-0 flex-1 auto-rows-fr overflow-y-auto",
				!large && people === 1 && "max-w-xs",
			)}
		>
			{call.peers.map((peer) => (
				<Tile
					key={peer.id}
					peer={peer}
					source="camera"
					call={call}
					className={tile}
				/>
			))}
			{alone && (
				<div
					className={cn(
						"grid place-content-center justify-items-center gap-2 rounded-2xl border border-dashed p-3 text-center text-xs text-muted-foreground",
						tile,
					)}
				>
					<UserPlusIcon className="size-5" />
					Waiting for others to join
				</div>
			)}
		</div>
	);
}

function Tile({
	peer,
	source,
	call,
	className,
	small,
}: {
	peer: Participant;
	source: VideoSource;
	call: Call;
	className: string;
	small?: boolean;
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
	const connecting = !local && !call.video?.remote.has(peer.id);
	return (
		<div
			style={{ "--tile-hue": hue(peer.name) } as CSSProperties}
			className={cn(
				"relative isolate grid min-w-0 place-items-center overflow-hidden rounded-2xl",
				track
					? "bg-black"
					: "bg-[oklch(0.955_0.025_var(--tile-hue))] dark:bg-[oklch(0.27_0.035_var(--tile-hue))]",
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
					className={cn(
						"bg-background/70 text-foreground/80 shadow-sm ring-4 ring-background/40 dark:bg-background/40",
						small ? "size-10 text-xs" : "size-14 text-base sm:size-16",
						connecting && "opacity-60",
					)}
				/>
			)}
			{muted && (
				<span
					className={cn(
						"absolute top-2 right-2 grid place-items-center rounded-full bg-destructive text-white shadow-sm",
						small ? "size-5" : "size-6",
					)}
				>
					<MicrophoneSlashIcon
						weight="bold"
						className={small ? "size-3" : "size-3.5"}
					/>
					<span className="sr-only">Muted</span>
				</span>
			)}
			<div
				className={cn(
					"absolute bottom-2 left-2 flex max-w-[calc(100%-1rem)] items-center gap-1 rounded-full py-0.5 font-medium",
					small ? "px-1.5 text-[11px]" : "px-2 text-xs",
					track
						? "bg-black/55 text-white backdrop-blur-sm"
						: "bg-background/75 text-foreground backdrop-blur-sm",
				)}
			>
				<span className="truncate">{label}</span>
				{connecting && (
					<span className="shrink-0 text-muted-foreground">· Connecting</span>
				)}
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
				"absolute inset-0 -z-10 size-full",
				screen ? "object-contain" : "object-cover",
				mirror && "-scale-x-100",
			)}
		/>
	);
}
