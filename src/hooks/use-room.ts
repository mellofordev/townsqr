import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState } from "react";
import { HuddleAudio } from "#/lib/huddle-audio.ts";
import type { Command, Participant, RoomEvent } from "#/lib/realtime.ts";
import type { Channel, Workspace } from "#/lib/workspace.ts";

export function useRoom(workspace: Workspace, channel: Channel | null) {
	const client = useQueryClient();
	const userId = workspace.user.id;
	const organizationId = workspace.id;
	const channelId = channel?.id;
	const socket = useRef<WebSocket | null>(null);
	const audio = useRef<HuddleAudio | null>(null);
	const attempt = useRef(0);
	const [online, setOnline] = useState(false);
	const [count, setCount] = useState(0);
	const [self, setSelf] = useState<string | null>(null);
	const [peers, setPeers] = useState<Participant[]>([]);
	const [joining, setJoining] = useState(false);
	const [muted, setMuted] = useState(false);
	const [error, setError] = useState("");
	const [blocked, setBlocked] = useState(false);

	const send = useCallback((message: Command) => {
		if (socket.current?.readyState === WebSocket.OPEN)
			socket.current.send(JSON.stringify(message));
	}, []);

	const leave = useCallback(
		(reason = "") => {
			attempt.current++;
			audio.current?.stop();
			audio.current = null;
			send({ type: "leave" });
			setSelf(null);
			setJoining(false);
			setMuted(false);
			setBlocked(false);
			setPeers([]);
			setError(reason);
		},
		[send],
	);

	async function join() {
		if (joining || !online || audio.current) return;
		if (!navigator.mediaDevices?.getUserMedia || !window.RTCPeerConnection) {
			setError(
				"Audio needs a browser with microphone support on HTTPS or localhost.",
			);
			return;
		}
		const id = ++attempt.current;
		setJoining(true);
		setError("");
		try {
			const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
			if (attempt.current !== id) {
				for (const track of stream.getTracks()) track.stop();
				return;
			}
			audio.current = new HuddleAudio(stream, send, setError, setBlocked);
			for (const track of stream.getAudioTracks())
				track.onended = () => {
					if (attempt.current === id) leave("Microphone disconnected.");
				};
			send({ type: "join" });
		} catch {
			if (attempt.current === id)
				leave(
					"Could not use your microphone. Check permissions and try again.",
				);
		}
	}

	useEffect(() => {
		const url = new URL("/api/realtime", window.location.href);
		url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
		url.searchParams.set("workspace", organizationId);
		if (channelId) url.searchParams.set("channel", channelId);
		let disposed = false;
		let failures = 0;
		let lastPong = 0;
		let retry: number | undefined;
		let refresh: number | undefined;
		let lastSync = Date.now();
		const invalidate = (workspaceChanged: boolean) => {
			if (workspaceChanged) {
				lastSync = Date.now();
				void client.invalidateQueries({ queryKey: ["workspace", userId] });
			}
			for (const kind of ["feed", "knowledge"]) {
				void client.invalidateQueries({
					queryKey: [kind, userId, organizationId],
				});
			}
		};
		function connect() {
			const ws = new WebSocket(url);
			socket.current = ws;
			lastPong = Date.now();
			ws.onopen = () => {
				if (disposed) return;
				failures = 0;
				lastPong = Date.now();
				setOnline(true);
				// Reconcile the initial read/subscribe gap and any missed events.
				invalidate(true);
			};
			ws.onmessage = ({ data }) => {
				if (disposed || ws !== socket.current) return;
				lastPong = Date.now();
				if (data === "pong") return;
				const event: RoomEvent = JSON.parse(data);
				switch (event.type) {
					case "workspace.changed":
						invalidate(true);
						break;
					case "feed.changed":
						if (refresh === undefined)
							refresh = window.setTimeout(() => {
								refresh = undefined;
								invalidate(false);
							}, 100);
						break;
					case "huddle":
						setCount(event.count);
						if (event.self && audio.current) {
							setJoining(false);
							setSelf(event.self);
							setPeers(event.peers);
							audio.current.sync(event.self, event.peers);
						}
						break;
					case "signal":
						audio.current?.receive(event.from, event.signal);
						break;
					case "denied":
						leave(event.reason);
						break;
				}
			};
			ws.onclose = ({ code }) => {
				if (disposed || ws !== socket.current) return;
				socket.current = null;
				setOnline(false);
				setCount(0);
				leave(
					audio.current ? "Connection lost. Rejoin when you’re ready." : "",
				);
				if (code === 4003) invalidate(true);
				const backoff = Math.min(30_000, 750 * 2 ** failures++);
				retry = window.setTimeout(connect, backoff + Math.random() * 500);
			};
		}
		connect();
		const check = window.setInterval(() => {
			const ws = socket.current;
			if (ws && Date.now() - lastPong > 65_000) ws.close();
			else if (ws?.readyState === WebSocket.OPEN) ws.send("ping");
			const interval = ws?.readyState === WebSocket.OPEN ? 120_000 : 10_000;
			if (!document.hidden && Date.now() - lastSync >= interval)
				invalidate(true);
		}, 10_000);
		return () => {
			disposed = true;
			attempt.current++;
			window.clearInterval(check);
			window.clearTimeout(retry);
			window.clearTimeout(refresh);
			audio.current?.stop();
			audio.current = null;
			socket.current?.close();
			socket.current = null;
		};
	}, [client, userId, organizationId, channelId, leave]);

	return {
		online,
		count,
		peers,
		self,
		joining,
		muted,
		blocked,
		error,
		join,
		play: () => audio.current?.play(),
		leave: () => leave(),
		toggleMute() {
			audio.current?.mute(!muted);
			setMuted(!muted);
		},
	};
}
