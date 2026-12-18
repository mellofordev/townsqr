import { useQueryClient } from "@tanstack/react-query";
import { useMatches } from "@tanstack/react-router";
import { createContext, useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { CallMedia, type VideoState } from "#/lib/call-media.ts";
import { openRoomSocket } from "#/lib/room-socket.ts";
import { userKeys } from "#/store/query-keys.ts";
import type { PostId, WorkspaceId } from "#/types/model.ts";
import type { Command, Participant, VideoSource } from "#/types/realtime.ts";
import type { Channel } from "#/types/workspace.ts";

type Session =
	| { status: "idle" }
	| { status: "joining"; channel: Channel }
	| {
			status: "joined";
			channel: Channel;
			self: Participant["id"];
			peers: Participant[];
	  };

export type Call = ReturnType<typeof useCall>;
export const CallContext = createContext<Call | null>(null);

function reportCallError(message: string) {
	if (message) toast.error(message, { id: "town-error", duration: 6000 });
	else toast.dismiss("town-error");
}

// Mounted once above the router outlet. A join pins its own channel socket
// until leave, workspace/account change, permission loss or disconnect.
export function useCall() {
	const route = useMatches({
		select: (matches) => {
			const match = matches.at(-1);
			if (match?.status === "pending") return "pending" as const;
			return match?.loaderData?.workspace;
		},
	});
	const pending = route === "pending";
	const workspaceId = pending ? undefined : route?.id;
	const userId = pending ? undefined : route?.user.id;
	const owner = useRef<{ workspaceId: WorkspaceId; userId: string } | null>(
		null,
	);
	const client = useQueryClient();
	const media = useRef<CallMedia | null>(null);
	const disconnect = useRef<(() => void) | null>(null);
	const [session, setSession] = useState<Session>({ status: "idle" });
	const [muted, setMuted] = useState(false);
	const [video, setVideo] = useState<VideoState>();
	const [blocked, setBlocked] = useState(false);
	const [compact, setCompact] = useState(false);
	const [expanded, setExpanded] = useState(false);

	const leave = useCallback((reason = "") => {
		disconnect.current?.();
		disconnect.current = null;
		owner.current = null;
		media.current?.stop();
		media.current = null;
		setSession({ status: "idle" });
		setMuted(false);
		setVideo(undefined);
		setBlocked(false);
		setCompact(false);
		setExpanded(false);
		if (reason) reportCallError(reason);
	}, []);

	useEffect(() => {
		if (
			!pending &&
			owner.current &&
			(owner.current.workspaceId !== workspaceId ||
				owner.current.userId !== userId)
		)
			leave();
	}, [workspaceId, userId, pending, leave]);

	useEffect(() => {
		const end = () => leave();
		window.addEventListener("pagehide", end);
		return () => {
			window.removeEventListener("pagehide", end);
			end();
		};
	}, [leave]);

	function join(origin: Channel, postId?: PostId) {
		if (disconnect.current || !workspaceId || !userId) return;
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
		const socket = openRoomSocket({
			workspaceId,
			channelId: origin.id,
			onOpen() {
				if (media.current) socket.send(request);
			},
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
							setSession({
								status: "joined",
								channel: origin,
								self: event.self,
								peers: event.peers,
							});
							media.current.sync(event.self, event.peers);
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
				if (disposed) {
					for (const track of stream.getTracks()) track.stop();
					return;
				}
				media.current = new CallMedia(stream, {
					send: socket.send,
					error: reportCallError,
					blocked: setBlocked,
					update: setVideo,
				});
				for (const track of stream.getAudioTracks())
					track.onended = () => {
						if (!disposed) leave("Microphone disconnected.");
					};
				socket.send(request);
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
		self: session.status === "joined" ? session.self : null,
		peers: session.status === "joined" ? session.peers : [],
		muted,
		video,
		blocked,
		compact,
		expanded,
		setCompact,
		setExpanded,
		join,
		leave: () => leave(),
		play: () => media.current?.play(),
		toggleVideo: (source: VideoSource) => media.current?.toggle(source),
		toggleMute() {
			media.current?.mute(!muted);
			setMuted(!muted);
		},
	};
}
