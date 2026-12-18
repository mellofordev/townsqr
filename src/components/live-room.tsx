import { Popover } from "@base-ui/react/popover";
import {
	HeadphonesIcon,
	MicrophoneIcon,
	MicrophoneSlashIcon,
	PhoneDisconnectIcon,
	SpeakerHighIcon,
} from "@phosphor-icons/react";
import { Avatar } from "#/components/avatar.tsx";
import { Button } from "#/components/ui/button.tsx";
import { useRoom } from "#/hooks/use-room.ts";
import { huddleLimit } from "#/lib/realtime.ts";
import { cn } from "#/lib/utils.ts";
import type { Channel, Workspace } from "#/lib/workspace.ts";

export function LiveRoom({
	workspace,
	channel,
}: {
	workspace: Workspace;
	channel: Channel | null;
}) {
	const room = useRoom(workspace, channel);
	if (!channel) return null;
	const full = room.count >= huddleLimit;
	const label = room.self ? "In huddle" : room.count ? "Join huddle" : "Huddle";
	return (
		<Popover.Root>
			<Popover.Trigger
				render={
					<Button
						variant="outline"
						size="sm"
						aria-label={label}
						className={cn(
							"max-[36rem]:px-2",
							room.count > 0 && "text-emerald-700 dark:text-emerald-400",
						)}
					/>
				}
			>
				<HeadphonesIcon weight={room.self ? "fill" : "regular"} />
				<span className="max-[36rem]:hidden">{label}</span>
				{room.count > 0 && <span className="tabular-nums">{room.count}</span>}
				{room.self && room.muted && <MicrophoneSlashIcon />}
				{(room.error || room.blocked) && (
					<span className="size-1.5 rounded-full bg-destructive" />
				)}
			</Popover.Trigger>
			<Popover.Portal>
				<Popover.Positioner
					side="bottom"
					align="end"
					sideOffset={8}
					className="z-50"
				>
					<Popover.Popup className="ui-popup grid max-h-(--available-height) w-72 max-w-[calc(100vw-2rem)] origin-(--transform-origin) gap-3 overflow-y-auto rounded-xl bg-popover p-4 text-sm text-popover-foreground shadow-(--float)">
						<div className="min-w-0">
							<Popover.Title className="truncate font-semibold">
								Huddle in #{channel.name}
							</Popover.Title>
							<Popover.Description
								className="mt-1 text-xs leading-relaxed text-muted-foreground"
								aria-live="polite"
							>
								{description(room)}
							</Popover.Description>
						</div>
						{room.self && (
							<ul className="grid gap-2">
								{room.peers.map((peer) => (
									<li className="flex items-center gap-2" key={peer.id}>
										<Avatar name={peer.name} small />
										<span className="min-w-0 flex-1 truncate">
											{peer.name}
											{peer.id === room.self && " (you)"}
										</span>
										{peer.muted && (
											<span className="flex items-center text-muted-foreground">
												<MicrophoneSlashIcon size={16} />
												<span className="sr-only">Muted</span>
											</span>
										)}
									</li>
								))}
							</ul>
						)}
						{room.error && (
							<p role="alert" className="text-xs text-destructive">
								{room.error}
							</p>
						)}
						{room.blocked && (
							<Button variant="secondary" onClick={room.play}>
								<SpeakerHighIcon />
								Play audio
							</Button>
						)}
						{room.self ? (
							<div className="flex gap-2">
								<Button
									className="flex-1"
									variant="secondary"
									onClick={room.toggleMute}
								>
									{room.muted ? <MicrophoneSlashIcon /> : <MicrophoneIcon />}
									{room.muted ? "Unmute" : "Mute"}
								</Button>
								<Button variant="destructive" onClick={room.leave}>
									<PhoneDisconnectIcon />
									Leave
								</Button>
							</div>
						) : room.joining ? (
							<Button variant="secondary" onClick={room.leave}>
								Cancel
							</Button>
						) : (
							<Button onClick={room.join} disabled={!room.online || full}>
								<HeadphonesIcon />
								{room.count > 0 ? "Join huddle" : "Start huddle"}
							</Button>
						)}
					</Popover.Popup>
				</Popover.Positioner>
			</Popover.Portal>
		</Popover.Root>
	);
}

function description(room: ReturnType<typeof useRoom>) {
	if (!room.online) return "Connecting to the channel…";
	if (room.self)
		return room.count === 1
			? "Waiting for others to join."
			: `${room.count} people in this huddle`;
	if (room.joining) return "Connecting your microphone…";
	if (room.count >= huddleLimit) return "This huddle is full.";
	if (room.count)
		return `${room.count} here now. Join with your microphone on.`;
	return `Start an audio call for up to ${huddleLimit} people. Leaving this channel ends your call.`;
}
