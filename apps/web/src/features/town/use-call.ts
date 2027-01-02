import { useQueryClient } from "@tanstack/react-query";
import { userKeys } from "@townsqr/client/query-keys";
import { openRoomSocket } from "@townsqr/client/room-socket";
import type { PostId, WorkspaceId } from "@townsqr/contract/model";
import type {
	Command,
	Participant,
	VideoSource,
} from "@townsqr/contract/realtime";
import type { Channel } from "@townsqr/contract/workspace";
import { createContext, useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { type CallHealth, watchHealth } from "#/features/town/call/health.ts";
import { CallMedia, type VideoState } from "#/features/town/call/media.ts";
import { connectRealtime } from "#/lib/api.ts";
import { playSound } from "#/lib/sounds.ts";

type Session =
	| { status: "idle" }
	| { status: "joining"; channel: Channel }
	| {
			status: "joined";
			channel: Channel;
			postId: PostId;
			self: Participant["id"];
			peers: Participant[];
	  };

const healthy: CallHealth = { talking: false, poor: false };

export type Call = ReturnType<typeof useCall>;
export const CallContext = createContext<Call | null>(null);

function reportCallError(message: string) {
	if (message) toast.error(message, { id: "town-error" });
	else toast.dismiss("town-error");
}

// Mounted above the workspace outlet. A join pins its own channel socket
// until leave, workspace/account change, permission loss or disconnect.
export function useCall(workspaceId: WorkspaceId, userId: string) {
	const owner = useRef<{ workspaceId: WorkspaceId; userId: string } | null>(
		null,
	);
	const client = useQueryClient();
	const media = useRef<CallMedia | null>(null);
	const disconnect = useRef<(() => void) | null>(null);
	const stopHealth = useRef<(() => void) | null>(null);
	const [session, setSession] = useState<Session>({ status: "idle" });
	const [muted, setMuted] = useState(false);
	const [video, setVideo] = useState<VideoState>();
	const [blocked, setBlocked] = useState(false);
	const [health, setHealth] = useState<CallHealth>(healthy);
	const [expanded, setExpanded] = useState(false);
	const cards = useRef(new Map<HTMLElement, boolean>());
	const [cardVisible, setCardVisible] = useState(false);
	const present = useRef<Set<string> | null>(null);

	const trackCard = useCallback(
		(element: HTMLElement, visible: boolean | null) => {
			if (visible === null) cards.current.delete(element);
			else cards.current.set(element, visible);
			setCardVisible([...cards.current.values()].some(Boolean));
		},
		[],
	);

	const leave = useCallback((reason = "") => {
		if (present.current) playSound("leave");
		present.current = null;
		disconnect.current?.();
		disconnect.current = null;
		owner.current = null;
		stopHealth.current?.();
		stopHealth.current = null;
		media.current?.stop();
		media.current = null;
		setSession({ status: "idle" });
		setMuted(false);
		setVideo(undefined);
		setBlocked(false);
		setHealth(healthy);
		setExpanded(false);
		if (reason) reportCallError(reason);
	}, []);

	useEffect(() => {
		if (
			owner.current &&
			(owner.current.workspaceId !== workspaceId ||
				owner.current.userId !== userId)
		)
			leave();
	}, [workspaceId, userId, leave]);

	useEffect(() => {
		const end = () => leave();
		window.addEventListener("pagehide", end);
		return () => {
			window.removeEventListener("pagehide", end);
			end();
		};
	}, [leave]);

	function join(
		origin: Channel,
		postId?: PostId,
		onJoined?: (postId: PostId) => void,
	) {
		if (disconnect.current) return;
		if (!navigator.mediaDevices?.getUserMedia || !window.RTCPeerConnection) {
			reportCallError("Towns need microphone support on HTTPS or localhost.");
			return;
		}
		owner.current = { workspaceId, userId };
		setSession({ status: "joining", channel: origin });
		toast.dismiss("town-error");
		let disposed = false;
		// Either the socket or the microphone may be ready first.
		const request: Command = postId
			? { type: "join", postId }
			: { type: "start" };
		let requested = false;
		function requestJoin() {
			if (requested || !media.current || !socket.isOpen()) return;
			requested = true;
			socket.send(request);
		}
		const socket = openRoomSocket({
			workspaceId,
			channelId: origin.id,
			connect: connectRealtime,
			onOpen: requestJoin,
			onClose(code) {
				leave(
					code === 4003
						? "You no longer have access to this Town."
						: "Town disconnected. Rejoin when you’re ready.",
				);
				void client.invalidateQueries({ queryKey: userKeys(userId).workspace });
			},
			onEvent(event) {
				switch (event.type) {
					case "iceServers":
						if (media.current) media.current.iceServers = event.servers;
						break;
					case "town":
						if (event.self && media.current) {
							const ids = new Set(event.peers.map((peer) => peer.id));
							const before = present.current;
							if (!before || [...ids].some((id) => !before.has(id)))
								playSound("join");
							else if ([...before].some((id) => !ids.has(id)))
								playSound("leave");
							present.current = ids;
							setSession({
								status: "joined",
								channel: origin,
								postId: event.postId,
								self: event.self,
								peers: event.peers,
							});
							media.current.sync(event.self, event.peers);
							if (!before) onJoined?.(event.postId);
						}
						break;
					case "signal":
						media.current?.receive(event.from, event.signal);
						break;
					case "denied":
						leave(event.reason);
						break;
				}
			},
		});
		disconnect.current = () => {
			disposed = true;
			socket.send({ type: "leave" });
			socket.close();
		};
		void navigator.mediaDevices
			.getUserMedia({ audio: true })
			.then((stream) => {
				if (
					disposed ||
					!stream.getAudioTracks().some((track) => track.readyState !== "ended")
				) {
					for (const track of stream.getTracks()) track.stop();
					if (!disposed) leave("Microphone disconnected.");
					return;
				}
				media.current = new CallMedia(stream, {
					send: socket.send,
					error: reportCallError,
					blocked: setBlocked,
					update: setVideo,
				});
				stopHealth.current = watchHealth(
					() => media.current?.connections() ?? [],
					setHealth,
				);
				for (const track of stream.getAudioTracks())
					track.onended = () => {
						if (!disposed) leave("Microphone disconnected.");
					};
				requestJoin();
			})
			.catch(() => {
				if (!disposed)
					leave(
						"Couldn’t open your microphone. Check permissions and try again.",
					);
			});
	}

	return {
		channel: session.status === "idle" ? null : session.channel,
		postId: session.status === "joined" ? session.postId : null,
		self: session.status === "joined" ? session.self : null,
		peers: session.status === "joined" ? session.peers : [],
		muted,
		video,
		blocked,
		health,
		expanded,
		setExpanded,
		cardVisible,
		trackCard,
		reveal() {
			const card = cards.current.keys().next().value;
			if (!card) return false;
			card.scrollIntoView({ behavior: "smooth", block: "center" });
			return true;
		},
		join,
		leave: () => leave(),
		play: () => media.current?.play(),
		toggleVideo: (source: VideoSource) => media.current?.toggle(source),
		toggleMute() {
			playSound(muted ? "unmute" : "mute");
			media.current?.mute(!muted);
			setMuted(!muted);
		},
	};
}
