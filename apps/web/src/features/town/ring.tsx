import { useMutation, useQuery } from "@tanstack/react-query";
import { workspacePeopleOptions } from "@townsqr/client/workspace";
import type { Notification } from "@townsqr/contract/notifications";
import type { Workspace } from "@townsqr/contract/workspace";
import { useEffect, useRef } from "react";
import { toast } from "sonner";
import { Avatar } from "#/components/avatar.tsx";
import { BellRingingIcon, MicrophoneIcon } from "#/components/icons.tsx";
import { Button } from "#/components/ui/button.tsx";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuSeparator,
	DropdownMenuTrigger,
} from "#/components/ui/dropdown-menu.tsx";
import type { Call } from "#/features/town/use-call.ts";
import { api } from "#/lib/api.ts";
import { startRinging } from "#/lib/sounds.ts";
import { cn } from "#/lib/utils.ts";

const ringFor = 30_000;

function people(count: number) {
	return count === 1 ? "1 person" : `${count} people`;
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
	const postId = call.postId;
	const name = call.channel?.name ?? "";
	const directory = useQuery(workspacePeopleOptions(api, workspace));
	const here = new Set(call.peers.map((peer) => peer.memberId));
	const away = (directory.data ?? []).filter(
		(person) => !person.agent && !here.has(person.memberId),
	);
	const ring = useMutation({
		mutationFn: (memberIds?: string[]) => {
			if (!postId) throw new Error("Not in a Town");
			return api.town.ring({
				organizationId: workspace.id,
				postId,
				memberIds,
			});
		},
		onSuccess: ({ rung }) => {
			if (rung) toast.success(`Ringing ${people(rung)}`);
			else
				toast(
					`Nobody to ring. They’re already here, muted #${name} or can’t open it.`,
				);
		},
		onError: () => toast.error("Couldn’t ring. Try again."),
	});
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
				<BellRingingIcon weight="bold" />
			</DropdownMenuTrigger>
			<DropdownMenuContent side="top" className="max-h-80 w-64">
				<DropdownMenuItem onClick={() => ring.mutate(undefined)}>
					<BellRingingIcon />
					Ring everyone in #{name}
				</DropdownMenuItem>
				{away.length > 0 && <DropdownMenuSeparator />}
				{away.map((person) => (
					<DropdownMenuItem
						key={person.memberId}
						onClick={() => ring.mutate([person.memberId])}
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

function IncomingRing({
	notification,
	channel,
	busy,
	onJoin,
	onDecline,
}: {
	notification: Notification;
	channel: string;
	busy: boolean;
	onJoin: () => void;
	onDecline: () => void;
}) {
	return (
		<div
			role="alertdialog"
			aria-label={`${notification.actor.name} is ringing you`}
			className="flex w-[min(22rem,calc(100vw-2rem))] items-center gap-3 rounded-2xl bg-popover p-3 text-popover-foreground shadow-(--float) ring-1 ring-(--panel-ring)"
		>
			<span className="relative shrink-0">
				<Avatar
					name={notification.actor.name}
					image={notification.actor.image}
				/>
				<span className="absolute -right-1 -bottom-1 grid size-4.5 place-items-center rounded-full bg-emerald-500 text-white ring-2 ring-popover">
					<BellRingingIcon weight="fill" className="ui-ringing size-2.5" />
				</span>
			</span>
			<span className="grid min-w-0 flex-1 leading-tight">
				<span className="truncate text-sm font-semibold">
					{notification.actor.name}
				</span>
				<span className="truncate text-xs text-muted-foreground">
					{busy
						? `Ringing you to #${channel}. Leave your Town to join.`
						: `Ringing you to Town in #${channel}`}
				</span>
			</span>
			<Button variant="secondary" size="sm" onClick={onDecline}>
				Decline
			</Button>
			<Button size="sm" disabled={busy} onClick={onJoin}>
				<MicrophoneIcon weight="bold" />
				Join
			</Button>
		</div>
	);
}

// Shows a ring until it is answered, declined or times out. The sound plays
// in one tab; the prompt appears in each.
export function useIncomingRing(workspace: Workspace, call: Call) {
	const latest = useRef({ workspace, call });
	useEffect(() => {
		latest.current = { workspace, call };
	}, [workspace, call]);
	return (notification: Notification) => {
		const { workspace, call } = latest.current;
		const channel = workspace.channels.find(
			(item) => item.id === notification.channelId,
		);
		const postId = notification.postId;
		if (!channel || !postId || call.postId === postId) return;
		const id = `ring-${postId}`;
		const stop = startRinging(ringFor);
		const markRead = () =>
			void api.notifications
				.markRead({
					organizationId: workspace.id,
					target: { kind: "ids", ids: [notification.id] },
				})
				.catch(() => {});
		toast.custom(
			() => (
				<IncomingRing
					notification={notification}
					channel={channel.name}
					busy={!!latest.current.call.channel}
					onJoin={() => {
						toast.dismiss(id);
						markRead();
						latest.current.call.join(channel, postId);
					}}
					onDecline={() => {
						toast.dismiss(id);
						markRead();
					}}
				/>
			),
			{
				id,
				duration: ringFor,
				onDismiss: stop,
				onAutoClose: stop,
			},
		);
	};
}
