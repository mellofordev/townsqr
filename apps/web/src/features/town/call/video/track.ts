import type { VideoSource } from "@townsqr/contract/realtime";
import {
	firstFrameTimeout,
	playbackTimeout,
} from "#/features/town/call/timing.ts";
import { canDecode, canEncode, decodeVideo, encodeVideo } from "./codecs.ts";
import { VideoFrames } from "./frames.ts";
import {
	direct,
	type Link,
	type Message,
	mayHelp,
	type Plan,
	send,
} from "./protocol.ts";
import { helperCount, type parsePiece, stripe } from "./stripes.ts";

// Rotate the helper order relative to the publisher and space the five
// lanes around the room. With N eligible cameras on, each participant
// forwards exactly five lanes, independent of connection arrival order.
export function orderHelpers(publisher: string, ids: string[]) {
	const sorted = ids.toSorted();
	const first = Math.max(
		0,
		sorted.findIndex((id) => id > publisher),
	);
	const ring = sorted.slice(first).concat(sorted.slice(0, first));
	const lanes = new Set(
		Array.from({ length: helperCount }, (_, i) =>
			Math.floor((i * ring.length) / helperCount),
		),
	);
	return [
		...ring.filter((_, i) => lanes.has(i)),
		...ring.filter((_, i) => !lanes.has(i)),
	];
}

export class DistributedTrack {
	private members = new Set<string>();
	private presenter?: string;
	private local?: MediaStreamTrack;
	private cameras = 0;
	private encoder?: ReturnType<typeof encodeVideo>;
	private plan?: Plan;
	private disabled = false;
	private timer?: number;
	private watchdog?: number;
	private closeCodec?: () => void;
	private frames?: VideoFrames;
	private remote?: MediaStreamTrack;
	private playing = new Map<string, { deadline: number; seq: number }>();
	private excluded = new Set<string>();

	constructor(
		readonly source: VideoSource,
		private self: string,
		private links: Map<string, Link>,
		private sessions: Map<number, DistributedTrack>,
		private notify: (source?: VideoSource) => void,
	) {}

	private changed() {
		this.notify(this.presenter === this.self ? this.source : undefined);
	}

	remove(id: string) {
		if (this.plan && this.presenter === id) this.fallback();
		else if (this.playing.has(id)) this.exclude(id);
	}

	sync(members: Set<string>, presenter: string | undefined, cameras: number) {
		this.cameras = cameras;
		if (
			this.presenter === presenter &&
			members.size === this.members.size &&
			[...members].every((id) => this.members.has(id))
		) {
			this.encoder?.update(cameras);
			return;
		}
		this.reset();
		this.members = members;
		this.presenter = presenter;
		this.disabled = false;
		this.schedule();
	}

	setTrack(track?: MediaStreamTrack) {
		this.reset();
		this.local = track;
		this.disabled = false;
		this.schedule();
	}

	outgoing(id: string) {
		if (this.playing.has(id)) return null;
		// Wait briefly for the authoritative roster before starting many RTP encoders.
		if (this.timer !== undefined && this.links.get(id)?.role) return null;
		return this.local ?? null;
	}

	incoming(id: string) {
		return this.presenter === id ? this.remote : undefined;
	}

	private send(id: string, message: Message | ArrayBuffer | string) {
		const link = this.links.get(id);
		if (this.source === "camera" && !link?.cameras) return;
		send(link, message);
	}
	private supports(link: Link) {
		return this.source === "screen" || link.cameras;
	}

	// Let one slow viewer fall back independently. If most viewers lag by
	// half a second, skip capture before encoding. Always allow a fresh key
	// frame so a missing acknowledgement cannot deadlock the stream.
	private backlogged(next: number, fps: number) {
		let delayed = 0;
		for (const { seq } of this.playing.values()) {
			if (next - seq - 1 >= Math.ceil(fps / 2)) delayed++;
		}
		return delayed * 2 > this.playing.size;
	}

	// A data channel can open after distribution has started. Admit that
	// viewer to the existing plan without restarting the other decoders.
	ready(id: string, link: Link) {
		if (!this.local || !this.members.has(id) || !this.supports(link)) return;
		const plan = this.plan;
		if (!plan) return this.schedule();
		if (
			this.presenter !== this.self ||
			plan.viewers.includes(id) ||
			!direct(link)
		)
			return;
		plan.viewers.push(id);
		this.playing.set(id, { deadline: this.firstFrameDeadline(), seq: -1 });
		this.send(id, plan);
		for (const helper of plan.viewers.slice(0, helperCount))
			if (this.playing.has(helper))
				this.send(helper, {
					type: "include",
					session: plan.session,
					viewer: id,
				});
		this.changed();
	}

	private firstFrameDeadline() {
		return performance.now() + firstFrameTimeout(this.members.size);
	}

	private schedule() {
		if (
			!this.local ||
			!canEncode() ||
			this.plan ||
			this.disabled ||
			this.timer !== undefined ||
			(this.presenter && this.self !== this.presenter) ||
			this.members.size <= helperCount ||
			[...this.links.values()].filter(
				(link) => link.role === "helper" && this.supports(link),
			).length < helperCount
		)
			return;
		// Coalesce arrivals and allow the publisher's video event to arrive.
		this.timer = window.setTimeout(() => {
			this.timer = undefined;
			if (this.presenter === this.self && this.local) this.start(this.local);
			this.changed();
		}, 500);
	}

	private start(track: MediaStreamTrack) {
		const helpers: string[] = [];
		const viewers: string[] = [];
		for (const [id, link] of this.links) {
			if (
				!this.members.has(id) ||
				!link.role ||
				!this.supports(link) ||
				!direct(link)
			)
				continue;
			if (link.role === "helper") helpers.push(id);
			else viewers.push(id);
		}
		if (helpers.length < helperCount) return;
		const plan: Plan = {
			type: "start",
			source: this.source,
			session: new DataView(
				crypto.getRandomValues(new Uint8Array(4)).buffer,
			).getUint32(0),
			viewers: [
				...(this.source === "camera"
					? orderHelpers(this.self, helpers)
					: helpers),
				...viewers,
			],
		};
		if (this.sessions.has(plan.session)) return;
		this.plan = plan;
		this.sessions.set(plan.session, this);
		for (const id of plan.viewers) this.send(id, plan);
		const fail = () => {
			if (this.plan === plan) this.fallback();
		};
		try {
			this.encoder = encodeVideo(
				this.source,
				this.cameras,
				track,
				(seq, key, hash, data) => {
					if (this.plan !== plan) return;
					const frame: Message = {
						type: "frame",
						session: plan.session,
						seq,
						key,
						hash,
						size: data.length,
					};
					const description = JSON.stringify(frame);
					for (const id of this.playing.keys()) this.send(id, description);
					stripe(data, plan.session, seq, (lane, packet) => {
						const helper = plan.viewers[lane];
						if (helper && this.playing.has(helper)) this.send(helper, packet);
					});
				},
				fail,
				(next, fps) => this.backlogged(next, fps),
				this.members.size,
			);
			this.playing.clear();
			for (const id of plan.viewers)
				this.playing.set(id, { deadline: this.firstFrameDeadline(), seq: -1 });
			this.watchdog = window.setInterval(() => {
				const now = performance.now();
				for (const [id, { deadline }] of this.playing)
					if (now > deadline) this.exclude(id);
			}, 1000);
		} catch {
			fail();
		}
	}

	// A single slow viewer should cost one native stream, not force the
	// presenter to turn on every native sender. Keep four working lanes.
	private exclude(id: string) {
		const plan = this.plan;
		if (!plan || !this.playing.delete(id)) return;
		const helpers = plan.viewers.slice(0, helperCount);
		if (helpers.filter((h) => this.playing.has(h)).length < helperCount - 1)
			return this.fallback();
		this.send(id, { type: "stop", session: plan.session });
		for (const helper of helpers)
			if (this.playing.has(helper))
				this.send(helper, {
					type: "exclude",
					session: plan.session,
					viewer: id,
				});
		this.changed();
	}

	message(id: string, msg: Exclude<Message, { type: "ready" }>) {
		if (msg.type === "start") {
			if (
				id !== this.presenter ||
				this.plan ||
				this.disabled ||
				!canDecode() ||
				!msg.viewers.includes(this.self) ||
				new Set(msg.viewers).size !== msg.viewers.length ||
				msg.viewers.some((v) => v === id || !this.members.has(v))
			)
				return;
			this.watch(id, msg);
			return;
		}
		if (!this.plan || msg.session !== this.plan.session) return;
		if (id === this.presenter) {
			if (msg.type === "frame") this.frames?.describe(msg);
			if (msg.type === "stop") this.fallback();
			if (
				msg.type === "include" &&
				this.members.has(msg.viewer) &&
				msg.viewer !== id &&
				!this.plan.viewers.includes(msg.viewer)
			)
				this.plan.viewers.push(msg.viewer);
			if (msg.type === "exclude" && this.plan.viewers.includes(msg.viewer))
				this.excluded.add(msg.viewer);
		} else if (this.self === this.presenter && this.playing.has(id)) {
			if (msg.type === "playing")
				this.playing.set(id, {
					deadline: performance.now() + playbackTimeout,
					seq: msg.seq ?? -1,
				});
			if (msg.type === "stop") this.exclude(id);
		}
	}

	private watch(presenter: string, plan: Plan) {
		if (this.sessions.has(plan.session)) return;
		this.plan = plan;
		this.sessions.set(plan.session, this);
		const fail = () => {
			if (this.plan === plan) this.fallback();
		};
		let deadline = this.firstFrameDeadline();
		let reported = -Infinity;
		try {
			const decoder = decodeVideo(
				this.source,
				(track, seq) => {
					if (this.plan !== plan) return;
					const now = performance.now();
					deadline = now + playbackTimeout;
					if (this.remote !== track) {
						this.remote = track;
						this.changed();
					}
					if (now - reported >= (this.source === "camera" ? 250 : 1000)) {
						reported = now;
						this.send(presenter, {
							type: "playing",
							session: plan.session,
							seq,
						});
					}
				},
				fail,
			);
			this.closeCodec = decoder.stop;
			this.frames = new VideoFrames(decoder.write, fail);
			this.watchdog = window.setInterval(() => {
				if (performance.now() > deadline) fail();
			}, 1000);
		} catch {
			fail();
		}
	}

	packet(
		from: string,
		packet: ArrayBuffer,
		piece: NonNullable<ReturnType<typeof parsePiece>>,
	) {
		const plan = this.plan;
		if (!plan || !this.frames) return;

		const helper = plan.viewers[piece.lane];
		if (from !== this.presenter) {
			if (from === helper) this.frames.piece(piece);
			return;
		}
		// Forward only a lane assigned to us by its original presenter, once.
		if (helper !== this.self || !mayHelp() || !this.frames.relay(piece)) return;
		for (const id of plan.viewers)
			if (id !== this.self && !this.excluded.has(id)) this.send(id, packet);
	}

	private fallback() {
		this.disabled = true;
		this.reset();
		this.changed();
	}

	private reset() {
		const plan = this.plan;
		this.plan = undefined;
		if (plan) this.sessions.delete(plan.session);
		if (plan && this.presenter) {
			const targets =
				this.presenter === this.self ? plan.viewers : [this.presenter];
			for (const id of targets)
				this.send(id, { type: "stop", session: plan.session });
		}
		window.clearTimeout(this.timer);
		this.timer = undefined;
		window.clearInterval(this.watchdog);
		this.playing.clear();
		this.excluded.clear();
		this.frames?.stop();
		this.frames = undefined;
		this.encoder?.stop();
		this.encoder = undefined;
		this.closeCodec?.();
		this.closeCodec = undefined;
		this.remote = undefined;
	}

	stop() {
		this.reset();
		this.local = undefined;
	}
}
