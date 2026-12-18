import type { Command, Participant, Signal } from "#/lib/realtime.ts";

type Peer = {
	connection: RTCPeerConnection;
	audio: HTMLAudioElement;
	candidates: RTCIceCandidateInit[];
	pending: Promise<void>;
};

// Audio flows directly between browsers. Each pair chooses the same offerer
// by comparing the two freshly assigned peer IDs, even on simultaneous joins.
export class HuddleAudio {
	private peers = new Map<string, Peer>();

	constructor(
		private stream: MediaStream,
		private send: (message: Command) => void,
		private error: (message: string) => void,
		private blocked: (blocked: boolean) => void,
	) {}

	mute(muted: boolean) {
		for (const track of this.stream.getAudioTracks()) track.enabled = !muted;
		this.send({ type: "mute", muted });
	}

	sync(self: string, participants: Participant[]) {
		for (const id of this.peers.keys()) {
			if (!participants.some((peer) => peer.id === id)) this.remove(id);
		}
		for (const { id } of participants) {
			if (id === self || this.peers.has(id)) continue;
			const connection = new RTCPeerConnection({
				iceServers: [{ urls: "stun:stun.cloudflare.com:3478" }],
			});
			const audio = new Audio();
			this.peers.set(id, {
				connection,
				audio,
				candidates: [],
				pending: Promise.resolve(),
			});
			connection.onicecandidate = ({ candidate }) => {
				if (!candidate) return;
				const { candidate: value, sdpMid, sdpMLineIndex } = candidate;
				this.send({
					type: "signal",
					to: id,
					signal: { type: "ice", candidate: value, sdpMid, sdpMLineIndex },
				});
			};
			connection.ontrack = ({ track }) => {
				if (track.kind !== "audio") return;
				audio.srcObject = new MediaStream([track]);
				void audio.play().catch(() => {
					if (this.peers.has(id)) this.blocked(true);
				});
			};
			connection.onconnectionstatechange = () => {
				if (connection.connectionState === "failed")
					this.error(
						"An audio connection failed. Leave and rejoin to try again.",
					);
			};
			for (const track of this.stream.getAudioTracks())
				connection.addTrack(track, this.stream);
			if (self < id) this.enqueue(id, () => this.describe(id, connection));
		}
	}

	private async describe(id: string, connection: RTCPeerConnection) {
		await connection.setLocalDescription();
		const local = connection.localDescription;
		if (!local || !this.peers.has(id)) return;
		if (local.type === "offer" || local.type === "answer") {
			this.send({
				type: "signal",
				to: id,
				signal: { type: local.type, sdp: local.sdp },
			});
		}
	}

	receive(id: string, signal: Signal) {
		this.enqueue(id, async ({ connection, candidates }) => {
			if (signal.type === "ice") {
				if (!connection.remoteDescription) candidates.push(signal);
				else await connection.addIceCandidate(signal);
				return;
			}
			await connection.setRemoteDescription(signal);
			for (const candidate of candidates.splice(0))
				await connection.addIceCandidate(candidate);
			if (signal.type === "offer") await this.describe(id, connection);
		});
	}

	private enqueue(id: string, task: (peer: Peer) => Promise<void>) {
		const peer = this.peers.get(id);
		if (!peer) return;
		peer.pending = peer.pending
			.then(() => {
				if (this.peers.has(id)) return task(peer);
			})
			.catch(() => {
				if (this.peers.has(id))
					this.error("Could not connect audio. Leave and rejoin to try again.");
			});
	}

	play() {
		this.blocked(false);
		for (const { audio } of this.peers.values()) {
			if (audio.srcObject) void audio.play().catch(() => this.blocked(true));
		}
	}

	private remove(id: string) {
		const peer = this.peers.get(id);
		if (!peer) return;
		this.peers.delete(id);
		peer.connection.close();
		peer.audio.pause();
		peer.audio.srcObject = null;
	}

	stop() {
		for (const track of this.stream.getTracks()) track.stop();
		for (const id of this.peers.keys()) this.remove(id);
	}
}
