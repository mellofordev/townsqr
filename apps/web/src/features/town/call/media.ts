import type {
	Command,
	Participant,
	Signal,
	VideoSource,
} from "@townsqr/contract/realtime";
import { limitCamera } from "#/features/town/call/video/codecs.ts";
import { VideoDistribution } from "#/features/town/call/video/distribution.ts";
import { offerSpacing } from "./timing.ts";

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
	gathering?: Extract<Signal, { type: "ice" }>[];
	pending: Promise<void>;
	offer?: number;
	retry?: number;
	video?: Record<VideoSource, RTCRtpTransceiver>;
};

// The WebSocket carries signaling only. Each pair of browsers owns one
// connection with a microphone and two independently switchable video tracks.
export class CallMedia {
	private peers = new Map<string, Peer>();
	private nextOffer = 0;
	private local: VideoTracks = {};
	private pending = new Set<VideoSource>();
	private stopped = false;
	private distribution = new VideoDistribution((source) => {
		if (this.stopped) return;
		if (source && this.local[source])
			for (const id of this.peers.keys()) this.sendVideo(id, source);
		this.publish();
	});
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

	connections() {
		return Array.from(this.peers.values(), (peer) => peer.connection);
	}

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
					camera:
						this.distribution.incoming(id, "camera") ??
						video.camera.receiver.track,
					screen:
						this.distribution.incoming(id, "screen") ??
						video.screen.receiver.track,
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
		this.distribution.setTrack(source, track);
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
			const track = this.distribution.outgoing(id, source);
			if (sender && sender.track !== track) await sender.replaceTrack(track);
			if (sender && track && source === "camera")
				await limitCamera(sender, this.distribution.cameraCount);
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
			this.distribution.connect(id, connection, self < id);
			connection.onicecandidate = ({ candidate }) => {
				if (!candidate || !this.peers.has(id)) return;
				const {
					candidate: value,
					sdpMid,
					sdpMLineIndex,
					usernameFragment,
				} = candidate;
				const signal: Signal = {
					type: "ice",
					candidate: value,
					sdpMid,
					sdpMLineIndex,
					usernameFragment,
				};
				if (peer.gathering) peer.gathering.push(signal);
				else this.events.send({ type: "signal", to: id, signal });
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
			// Accept incoming offers immediately. Spread our own offers across
			// successive rosters so a join burst doesn't negotiate every pair at once.
			let delay = 0;
			if (self < id) {
				const now = performance.now();
				if (participants.length > 10) {
					delay = Math.max(0, this.nextOffer - now);
					this.nextOffer = now + delay + offerSpacing;
				}
				const offer = () => {
					this.enqueue(id, async (peer) => {
						connection.addTransceiver("video");
						connection.addTransceiver("video");
						this.configureVideo(peer);
						await this.describe(id, connection);
					});
				};
				if (delay) peer.offer = window.setTimeout(offer, delay);
				else offer();
			}
			peer.retry = window.setTimeout(retry, delay + 8000);
		}
		if (this.distribution.sync(self, participants)) {
			for (const id of this.peers.keys()) {
				if (this.local.camera) this.sendVideo(id, "camera");
				if (this.local.screen) this.sendVideo(id, "screen");
			}
			this.publish();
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
		const peer = this.peers.get(id);
		if (!peer || peer.connection !== connection) return;
		// Give the browser a short window to include host candidates in SDP.
		// Late STUN/TURN results still trickle through the normal signal path.
		const gathered: NonNullable<Peer["gathering"]> = [];
		peer.gathering = gathered;
		try {
			await connection.setLocalDescription();
			if (connection.iceGatheringState !== "complete")
				await new Promise<void>((resolve) => window.setTimeout(resolve, 100));
		} finally {
			peer.gathering = undefined;
		}
		const local = connection.localDescription;
		if (!local || this.peers.get(id) !== peer) return;
		if (local.type === "offer" || local.type === "answer") {
			this.events.send({
				type: "signal",
				to: id,
				signal: { type: local.type, sdp: local.sdp },
			});
			for (const signal of gathered) {
				// Chromium puts the ICE username on the media section in SDP,
				// but repeats it on individual trickle candidates.
				const candidate = signal.candidate.replace(/ ufrag \S+/, "");
				if (!local.sdp.includes(`a=${candidate}\r\n`))
					this.events.send({ type: "signal", to: id, signal });
			}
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
		if (!this.peers.size) this.nextOffer = 0;
		this.distribution.remove(id);
		window.clearTimeout(peer.offer);
		window.clearTimeout(peer.retry);
		peer.connection.close();
		peer.audio.pause();
		peer.audio.srcObject = null;
		this.publish();
	}

	stop() {
		this.stopped = true;
		this.distribution.stop();
		for (const track of this.microphone.getTracks()) track.stop();
		this.local.camera?.stop();
		this.local.screen?.stop();
		this.local = {};
		for (const id of this.peers.keys()) this.remove(id);
	}
}
