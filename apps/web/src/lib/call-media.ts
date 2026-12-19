import type {
	Command,
	Participant,
	Signal,
	VideoSource,
} from "@townsqr/contract/realtime";

type VideoTracks = Partial<Record<VideoSource, MediaStreamTrack>>;
export type VideoState = {
	local: VideoTracks;
	remote: Map<string, VideoTracks>;
	pending: Set<VideoSource>;
};

type Peer = {
	connection: RTCPeerConnection;
	audio: HTMLAudioElement;
	candidates: RTCIceCandidateInit[];
	pending: Promise<void>;
	retry?: number;
	video?: Record<VideoSource, RTCRtpTransceiver>;
};

// The WebSocket carries signaling only. Each pair of browsers owns one
// connection with a microphone and two independently switchable video tracks.
export class CallMedia {
	private peers = new Map<string, Peer>();
	private local: VideoTracks = {};
	private pending = new Set<VideoSource>();
	private stopped = false;
	iceServers: RTCIceServer[] = [{ urls: "stun:stun.cloudflare.com:3478" }];

	constructor(
		private microphone: MediaStream,
		private events: {
			send: (message: Command) => void;
			error: (message: string) => void;
			blocked: (blocked: boolean) => void;
			update: (state: VideoState) => void;
		},
	) {}

	mute(muted: boolean) {
		for (const track of this.microphone.getAudioTracks())
			track.enabled = !muted;
		this.events.send({ type: "mute", muted });
	}

	private publish() {
		if (this.stopped) return;
		const remote = new Map<string, VideoTracks>();
		for (const [id, { video, connection }] of this.peers) {
			if (video && connection.connectionState === "connected")
				remote.set(id, {
					camera: video.camera.receiver.track,
					screen: video.screen.receiver.track,
				});
		}
		this.events.update({
			local: { ...this.local },
			remote,
			pending: new Set(this.pending),
		});
	}

	async toggle(source: VideoSource) {
		if (this.stopped || this.pending.has(source)) return;
		this.events.error("");
		if (this.local[source]) {
			this.setTrack(source, undefined);
			return;
		}
		this.pending.add(source);
		this.publish();
		try {
			// Invoke the display picker directly from the user's button press.
			const stream =
				source === "screen"
					? await navigator.mediaDevices.getDisplayMedia({
							video: { frameRate: { ideal: 15 }, width: { ideal: 1920 } },
							audio: false,
						})
					: await navigator.mediaDevices.getUserMedia({
							video: {
								width: { ideal: 640 },
								height: { ideal: 360 },
								frameRate: { ideal: 24 },
							},
							audio: false,
						});
			const track = stream.getVideoTracks()[0];
			for (const item of stream.getTracks())
				if (this.stopped || item !== track) item.stop();
			if (this.stopped) return;
			if (!track || track.readyState === "ended")
				throw new Error("No video track");
			track.onended = () => {
				if (this.local[source] === track) this.setTrack(source, undefined);
			};
			this.setTrack(source, track);
		} catch {
			if (!this.stopped)
				this.events.error(
					source === "camera"
						? "Couldn’t open your camera. Check camera permissions and try again."
						: "Screen sharing didn’t start. Choose a screen, window or tab to share.",
				);
		} finally {
			this.pending.delete(source);
			this.publish();
		}
	}

	private setTrack(source: VideoSource, track: MediaStreamTrack | undefined) {
		this.local[source]?.stop();
		this.local[source] = track;
		for (const id of this.peers.keys()) this.sendVideo(id, source);
		this.events.send({ type: "video", source, enabled: !!track });
		this.publish();
	}

	private sendVideo(id: string, source: VideoSource) {
		// Late arrivals negotiate the same audio-first connection. Attach any
		// live video only after the transport is ready.
		const peer = this.peers.get(id);
		if (peer?.connection.connectionState !== "connected") return;
		this.enqueue(id, async () => {
			const sender = peer.video?.[source].sender;
			const track = this.local[source] ?? null;
			if (sender && sender.track !== track) await sender.replaceTrack(track);
		});
	}

	sync(self: string, participants: Participant[]) {
		for (const id of this.peers.keys()) {
			if (!participants.some((peer) => peer.id === id)) this.remove(id);
		}
		for (const { id } of participants) {
			if (id === self || this.peers.has(id)) continue;
			const connection = new RTCPeerConnection({
				bundlePolicy: "max-bundle",
				iceServers: this.iceServers,
			});
			const audio = new Audio();
			const peer: Peer = {
				connection,
				audio,
				candidates: [],
				pending: Promise.resolve(),
			};
			this.peers.set(id, peer);
			connection.onicecandidate = ({ candidate }) => {
				if (!candidate || !this.peers.has(id)) return;
				const {
					candidate: value,
					sdpMid,
					sdpMLineIndex,
					usernameFragment,
				} = candidate;
				this.events.send({
					type: "signal",
					to: id,
					signal: {
						type: "ice",
						candidate: value,
						sdpMid,
						sdpMLineIndex,
						usernameFragment,
					},
				});
			};
			connection.ontrack = ({ track }) => {
				if (track.kind !== "audio" || !this.peers.has(id)) return;
				audio.srcObject = new MediaStream([track]);
				void audio.play().catch(() => {
					if (this.peers.has(id)) this.events.blocked(true);
				});
			};
			let attempts = 0;
			const retry = () => {
				if (!this.peers.has(id) || connection.connectionState === "connected")
					return;
				if (attempts++ >= 2) {
					this.events.error(
						"Couldn’t connect to a participant. Check your network and rejoin.",
					);
					return;
				}
				// Only the original offerer restarts ICE, avoiding competing offers.
				if (self < id)
					this.enqueue(id, async () => {
						if (
							connection.signalingState !== "stable" ||
							connection.connectionState === "connected"
						)
							return;
						connection.restartIce();
						await this.describe(id, connection);
					});
				peer.retry = window.setTimeout(retry, 8000);
			};
			peer.retry = window.setTimeout(retry, 8000);
			connection.onconnectionstatechange = () => {
				if (!this.peers.has(id)) return;
				this.publish();
				if (connection.connectionState === "connected") {
					window.clearTimeout(peer.retry);
					peer.retry = undefined;
					attempts = 0;
					this.sendVideo(id, "camera");
					this.sendVideo(id, "screen");
				} else if (peer.retry === undefined)
					peer.retry = window.setTimeout(retry, 4000);
			};
			for (const track of this.microphone.getAudioTracks())
				connection.addTrack(track, this.microphone);
			// Only one side creates the offer, even on simultaneous joins.
			if (self < id)
				this.enqueue(id, async (peer) => {
					connection.addTransceiver("video");
					connection.addTransceiver("video");
					this.configureVideo(peer);
					await this.describe(id, connection);
				});
		}
	}

	// The offer fixes the order. The answerer reuses its two negotiated
	// transceivers, otherwise it would create two extra, unpaired senders.
	private configureVideo(peer: Peer) {
		const [camera, screen] = peer.connection
			.getTransceivers()
			.filter((t) => t.receiver.track.kind === "video");
		if (!camera || !screen) throw new Error("Missing video transceiver");
		peer.video = { camera, screen };
		camera.direction = screen.direction = "sendrecv";
		this.publish();
	}

	private async describe(id: string, connection: RTCPeerConnection) {
		await connection.setLocalDescription();
		const local = connection.localDescription;
		if (!local || !this.peers.has(id)) return;
		if (local.type === "offer" || local.type === "answer") {
			this.events.send({
				type: "signal",
				to: id,
				signal: { type: local.type, sdp: local.sdp },
			});
		}
	}

	receive(id: string, signal: Signal) {
		this.enqueue(id, async (peer) => {
			const { connection, candidates } = peer;
			if (signal.type === "ice") {
				if (!connection.remoteDescription) candidates.push(signal);
				else await connection.addIceCandidate(signal);
				return;
			}
			await connection.setRemoteDescription(signal);
			for (const candidate of candidates.splice(0))
				await connection.addIceCandidate(candidate);
			if (signal.type === "offer") {
				this.configureVideo(peer);
				await this.describe(id, connection);
			}
		});
	}

	private enqueue(id: string, task: (peer: Peer) => Promise<void>) {
		const peer = this.peers.get(id);
		if (!peer) return;
		peer.pending = peer.pending
			.then(() => {
				return this.peers.has(id) ? task(peer) : undefined;
			})
			.catch(() => {
				if (this.peers.has(id))
					this.events.error(
						"Couldn’t connect to a participant. Leave and rejoin to try again.",
					);
			});
	}

	play() {
		this.events.blocked(false);
		for (const [id, { audio }] of this.peers) {
			if (audio.srcObject)
				void audio.play().catch(() => {
					if (this.peers.has(id)) this.events.blocked(true);
				});
		}
	}

	private remove(id: string) {
		const peer = this.peers.get(id);
		if (!peer) return;
		this.peers.delete(id);
		window.clearTimeout(peer.retry);
		peer.connection.close();
		peer.audio.pause();
		peer.audio.srcObject = null;
		this.publish();
	}

	stop() {
		this.stopped = true;
		for (const track of this.microphone.getTracks()) track.stop();
		this.local.camera?.stop();
		this.local.screen?.stop();
		this.local = {};
		for (const id of this.peers.keys()) this.remove(id);
	}
}
