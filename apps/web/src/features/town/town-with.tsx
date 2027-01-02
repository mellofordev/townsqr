import type { Person, Workspace } from "@townsqr/contract/workspace";
import { useContext } from "react";
import { ChannelIcon } from "#/components/channel-icon.tsx";
import { BellRingingIcon, TownIcon } from "#/components/icons.tsx";
import { Button } from "#/components/ui/button.tsx";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from "#/components/ui/dropdown-menu.tsx";
import { useRing } from "#/features/town/ring.tsx";
import { CallContext } from "#/features/town/use-call.ts";
import { useWatchedTown } from "#/store/room.ts";

export function TownWith({
	workspace,
	person,
	className,
}: {
	workspace: Workspace;
	person: Person;
	className?: string;
}) {
	const call = useContext(CallContext);
	const ring = useRing(workspace);
	const live = useWatchedTown();
	if (!call || !workspace.channels.length) return null;
	const memberIds = [person.memberId];
	if (call.channel) {
		const { channel, postId, peers } = call;
		const here = peers.some((peer) => peer.memberId === person.memberId);
		return (
			<Button
				variant="outline"
				className={className}
				disabled={!postId || here || ring.isPending}
				onClick={() => postId && ring.mutate({ channel, postId, memberIds })}
			>
				{here ? <TownIcon /> : <BellRingingIcon />}
				{here ? "In your Town" : "Ring to Town"}
			</Button>
		);
	}
	return (
		<DropdownMenu>
			<DropdownMenuTrigger
				render={<Button variant="outline" className={className} />}
			>
				<TownIcon />
				Start Town
			</DropdownMenuTrigger>
			<DropdownMenuContent align="end" className="max-h-80 w-64">
				<p className="px-2 pt-1.5 pb-2 text-xs text-pretty text-muted-foreground">
					Pick a channel to post it in. Your mic will be on, and {person.name}{" "}
					gets a ring to join.
				</p>
				{workspace.channels.map((channel) => (
					<DropdownMenuItem
						key={channel.id}
						onClick={() =>
							call.join(
								channel,
								live?.channelId === channel.id ? live.postId : undefined,
								(postId) => ring.mutate({ channel, postId, memberIds }),
							)
						}
					>
						<ChannelIcon channel={channel} />
						<span className="truncate">{channel.name}</span>
					</DropdownMenuItem>
				))}
			</DropdownMenuContent>
		</DropdownMenu>
	);
}
