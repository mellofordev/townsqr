import type { Participant, VideoSource } from "@townsqr/contract/realtime";
import { canDecode, canEncode } from "./codecs.ts";
import {
	control,
	type Link,
	label,
	type Message,
	mayHelp,
	send,
} from "./protocol.ts";
import { parsePiece } from "./stripes.ts";
import { DistributedTrack } from "./track.ts";

// One data channel per pair. Only a start from a publisher in the live
// roster can bind a session ID. Subsequent packets use that binding.
export class VideoDistribution {
	private links = new Map<string, Link>();
	private self = "";
	private streams = new Map<string, DistributedTrack>();
	private sessions = new Map<number, DistributedTrack>();
	private roster = "";
	cameraCount = 0;

	constructor(private changed: (source?: VideoSource) => void) {}

	connect(id: string, connection: RTCPeerConnection, offerer: boolean) {
		if (!canDecode() && !canEncode()) return;
		const attach = (channel: RTCDataChannel) => {
			if (channel.label !== label || this.links.has(id)) {
				channel.close();
				return;
			}
			const link: Link = { channel, connection };
			this.links.set(id, link);
			channel.binaryType = "arraybuffer";
			channel.onopen = () => {
				if (canDecode())
					send(link, { type: "ready", helper: mayHelp(), cameras: true });
			};
			channel.onmessage = ({ data }) => {
				if (this.links.get(id) !== link) return;
				if (data instanceof ArrayBuffer) {
					const piece = parsePiece(data);
					if (piece) this.sessions.get(piece.session)?.packet(id, data, piece);
				} else if (typeof data === "string" && data.length <= 2048) {
					try {
						const result = control.safeParse(JSON.parse(data));
						if (result.success) this.message(id, result.data);
					} catch {
						// Unrecognized data never changes the roster or native call.
					}
				}
			};
			channel.onclose = () => {
				if (this.links.get(id) === link) this.remove(id);
			};
		};
		if (offerer) {
			try {
				attach(connection.createDataChannel(label));
			} catch {
				// SCTP unavailable. The two native video transceivers still work.
			}
		} else connection.ondatachannel = ({ channel }) => attach(channel);
	}

	remove(id: string) {
		const link = this.links.get(id);
		this.links.delete(id);
		link?.channel.close();

		for (const stream of this.streams.values()) stream.remove(id);
	}

	private message(id: string, msg: Message) {
		if (msg.type === "ready") {
			const link = this.links.get(id);
			if (link && !link.role) {
				link.role = msg.helper ? "helper" : "viewer";
				link.cameras = msg.cameras;
				for (const stream of this.streams.values()) stream.ready(id, link);
			}
			return;
		}
		if (msg.type === "start") {
			if (this.sessions.has(msg.session)) return;
			this.get(id, msg.source)?.message(id, msg);
			return;
		}
		this.sessions.get(msg.session)?.message(id, msg);
	}

	sync(self: string, participants: Participant[]) {
		const ids = participants.map((p) => p.id).sort();
		const cameras = participants
			.filter((p) => p.camera)
			.map((p) => p.id)
			.sort();
		const screens = participants.filter((p) => p.screen);
		const presenter = screens.length === 1 ? screens[0]?.id : undefined;
		const roster = [presenter, ...ids, "cameras", ...cameras].join("/");
		if (this.roster === roster) return false;
		this.roster = roster;
		this.cameraCount = cameras.length;
		this.self = self;
		const members = new Set(ids);
		// The screen and local camera slots also hold a newly captured track
		// while the room confirms that publishing has started.
		const wanted = new Set(["screen", self, ...cameras]);
		for (const [key, stream] of this.streams) {
			if (wanted.has(key)) continue;
			stream.stop();
			this.streams.delete(key);
		}
		for (const key of wanted) {
			const source = key === "screen" ? "screen" : "camera";
			let stream = this.streams.get(key);
			if (!stream) {
				stream = new DistributedTrack(
					source,
					self,
					this.links,
					this.sessions,
					this.changed,
				);
				this.streams.set(key, stream);
			}
			const publisher =
				key === "screen" ? presenter : cameras.find((id) => id === key);
			stream.sync(members, publisher, cameras.length);
		}
		return true;
	}

	private get(id: string, source: VideoSource) {
		return this.streams.get(source === "screen" ? "screen" : id);
	}

	setTrack(source: VideoSource, track?: MediaStreamTrack) {
		this.get(this.self, source)?.setTrack(track);
	}

	outgoing(id: string, source: VideoSource) {
		return this.get(this.self, source)?.outgoing(id) ?? null;
	}

	incoming(id: string, source: VideoSource) {
		return this.get(id, source)?.incoming(id);
	}

	stop() {
		for (const stream of this.streams.values()) stream.stop();
		this.streams.clear();
		for (const id of this.links.keys()) this.remove(id);
	}
}
