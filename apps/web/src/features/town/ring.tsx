import { useMutation, useQuery } from "@tanstack/react-query";
import { createStore, useStore } from "@tanstack/react-store";
import { workspacePeopleOptions } from "@townsqr/client/workspace";
import type { PostId } from "@townsqr/contract/model";
import type { Notification } from "@townsqr/contract/notifications";
import type { Channel, Workspace } from "@townsqr/contract/workspace";
import { useContext, useEffect } from "react";
import { toast } from "sonner";
import { Avatar } from "#/components/avatar.tsx";
import { BellRingingIcon } from "#/components/icons.tsx";
import { Button } from "#/components/ui/button.tsx";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuSeparator,
	DropdownMenuTrigger,
} from "#/components/ui/dropdown-menu.tsx";
import { TownMark } from "#/features/town/town-mark.tsx";
import { type Call, CallContext } from "#/features/town/use-call.ts";
import { api } from "#/lib/api.ts";
import { startRinging } from "#/lib/sounds.ts";
import { cn } from "#/lib/utils.ts";
import { useWorkspace } from "#/store/workspace.ts";

const ringFor = 30_000;

function people(count: number) {
	return count === 1 ? "1 person" : `${count} people`;
}

export function useRing(workspace: Workspace) {
	return useMutation({
		mutationFn: ({
			postId,
			memberIds,
		}: {
			channel: Channel;
			postId: PostId;
			memberIds?: string[];
		}) => api.town.ring({ organizationId: workspace.id, postId, memberIds }),
		onSuccess: ({ rung }, { channel }) => {
			if (rung) toast.success(`Ringing ${people(rung)}`);
			else
				toast(
					`Nobody to ring. They’re already here, muted #${channel.name} or can’t open it.`,
				);
		},
		onError: () => toast.error("Couldn’t ring. Try again."),
	});
}

export function RingControl({
	workspace,
	call,
	className,
}: {
	workspace: Workspace;
	call: Call;
	className?: string;
}) {
	const { channel, postId } = call;
	const directory = useQuery(workspacePeopleOptions(api, workspace));
	const here = new Set(call.peers.map((peer) => peer.memberId));
	const away = (directory.data ?? []).filter(
		(person) => !person.agent && !here.has(person.memberId),
	);
	const ring = useRing(workspace);
	function ringPeople(memberIds?: string[]) {
		if (channel && postId) ring.mutate({ channel, postId, memberIds });
	}
	return (
		<DropdownMenu>
			<DropdownMenuTrigger
				render={
					<Button
						variant="ghost"
						aria-label="Ring people to join"
						disabled={!postId || ring.isPending}
						className={cn(
							"size-10 rounded-full bg-foreground/[0.06] hover:bg-foreground/[0.1] [&_svg]:size-5",
							className,
						)}
					/>
				}
			>
				<BellRingingIcon />
			</DropdownMenuTrigger>
			<DropdownMenuContent side="top" className="max-h-80 w-64">
				<DropdownMenuItem onClick={() => ringPeople()}>
					<BellRingingIcon />
					Ring everyone in #{channel?.name}
				</DropdownMenuItem>
				{away.length > 0 && <DropdownMenuSeparator />}
				{away.map((person) => (
					<DropdownMenuItem
						key={person.memberId}
						onClick={() => ringPeople([person.memberId])}
					>
						<Avatar
							name={person.name}
							image={person.image ?? undefined}
							small
						/>
						<span className="truncate">{person.name}</span>
					</DropdownMenuItem>
				))}
			</DropdownMenuContent>
		</DropdownMenu>
	);
}

type Ringing = {
	notification: Notification;
	channel: Channel;
	postId: PostId;
	stop: () => void;
};

const ringing = createStore<Ringing | null>(null);

function endRing() {
	ringing.state?.stop();
	ringing.setState(() => null);
}

// The sound plays in one tab. Every tab shows the ring until it is answered,
// declined or times out.
export function useIncomingRing(workspace: Workspace, call: Call) {
	const joined = call.channel?.id;
	useEffect(() => {
		if (joined && ringing.state?.channel.id === joined) endRing();
	}, [joined]);
	useEffect(() => endRing, []);
	return (notification: Notification) => {
		const channel = workspace.channels.find(
			(item) => item.id === notification.channelId,
		);
		const postId = notification.postId;
		if (!channel || !postId || call.channel?.id === channel.id) return;
		endRing();
		const silence = startRinging(ringFor);
		const timer = setTimeout(endRing, ringFor);
		ringing.setState(() => ({
			notification,
			channel,
			postId,
			stop() {
				clearTimeout(timer);
				silence();
			},
		}));
	};
}

export function IncomingRing({ onJoin }: { onJoin?: () => void }) {
	const ring = useStore(ringing, (state) => state);
	const call = useContext(CallContext);
	const workspace = useWorkspace();
	if (!ring || !call) return null;
	const { notification, channel, postId } = ring;
	const { id, actor } = notification;
	const busy = !!call.channel;
	function answer() {
		endRing();
		void api.notifications
			.markRead({
				organizationId: workspace.id,
				target: { kind: "ids", ids: [id] },
			})
			.catch(() => {});
	}
	return (
		<section
			role="alert"
			aria-label={`${actor.name} is ringing you`}
			className="ui-town-card grid gap-2.5 p-2"
		>
			<div className="flex min-w-0 items-center gap-2.5">
				<Avatar name={actor.name} image={actor.image} />
				<div className="min-w-0 flex-1">
					<p className="truncate text-sm font-medium">{actor.name}</p>
					<p className="truncate text-xs text-muted-foreground">
						Ringing you to #{channel.name}
					</p>
				</div>
				<TownMark state="talking" className="size-6" />
			</div>
			{busy && (
				<p className="text-xs text-muted-foreground">
					Leave your Town to join this one.
				</p>
			)}
			<div className="grid grid-cols-2 gap-2">
				<Button variant="secondary" onClick={answer}>
					Decline
				</Button>
				<Button
					disabled={busy}
					onClick={() => {
						answer();
						call.join(channel, postId);
						onJoin?.();
					}}
				>
					Join
				</Button>
			</div>
		</section>
	);
}
