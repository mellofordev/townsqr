import {
	assemble,
	fingerprint,
	type parsePiece,
	pieceWidth,
} from "./stripes.ts";

type FrameInfo = { seq: number; key: boolean; size: number; hash: string };
type PartialFrame = { info?: FrameInfo; pieces: Map<number, Uint8Array> };
type Piece = NonNullable<ReturnType<typeof parsePiece>>;
const windowSize = 8;

// Fragments on different helpers' ordered channels can race the presenter's
// frame description. Never feed a delta frame to the decoder across a gap.
export class VideoFrames {
	private frames = new Map<number, PartialFrame>();
	private next = 0;
	private latest = -1;
	private size = 0;
	private forwarded = -1;
	private needsKey = true;
	private checking = false;
	private stopped = false;

	constructor(
		private write: (
			seq: number,
			key: boolean,
			data: Uint8Array<ArrayBuffer>,
		) => void,
		private fail: () => void,
	) {}

	private frame(seq: number) {
		if (this.stopped || seq < this.next || seq > this.latest + windowSize)
			return;
		let current = this.frames.get(seq);
		if (!current) {
			current = { pieces: new Map() };
			this.frames.set(seq, current);
		}
		return current;
	}

	describe(info: FrameInfo) {
		if (this.stopped || info.seq <= this.latest) return;
		// Congested links can drop a frame description. Keep relaying newer
		// pieces and resume decoding at the next verified key frame.
		if (info.seq !== this.latest + 1) {
			this.needsKey = true;
			this.advance(info.seq);
		}
		this.latest = info.seq;
		this.size = info.size;
		this.forwarded = -1;
		if (info.seq >= this.next + windowSize) {
			this.needsKey = true;
			this.advance(info.seq - windowSize + 1);
		}
		const frame = this.frame(info.seq);
		if (frame) frame.info = info;
		this.drain();
	}

	piece({ seq, index, bytes }: Piece) {
		const frame = this.frame(seq);
		if (!frame || frame.pieces.has(index)) return false;
		frame.pieces.set(index, bytes);
		if (frame.info) this.drain();
		return true;
	}

	// The presenter's ordered channel sends its description, then the
	// assigned lane in index order. We might already have decoded from
	// the other four lanes, but another viewer may need this piece.
	relay(piece: Piece) {
		if (
			this.stopped ||
			piece.seq !== this.latest ||
			piece.index <= this.forwarded ||
			piece.bytes.length !== pieceWidth(this.size, piece.index)
		)
			return false;
		this.forwarded = piece.index;
		this.piece(piece);
		return true;
	}

	private advance(next: number) {
		for (const seq of this.frames.keys())
			if (seq < next) this.frames.delete(seq);
		this.next = next;
	}

	private drain() {
		if (this.checking || this.stopped) return;
		for (let seq = this.next; seq <= this.latest; seq++) {
			const frame = this.frames.get(seq);
			const info = frame?.info;
			if (
				!frame ||
				!info ||
				(!info.key && (this.needsKey || seq !== this.next))
			)
				continue;
			const data = assemble(info.size, frame.pieces);
			if (!data) continue;
			this.checking = true;
			void fingerprint(data)
				.then((hash) => {
					if (this.stopped) return;
					if (hash !== info.hash) return this.fail();
					this.checking = false;
					if (seq >= this.next) {
						this.advance(seq + 1);
						this.needsKey = false;
						this.write(seq, info.key, data);
					}
					this.drain();
				})
				.catch(this.fail);
			return;
		}
	}

	stop() {
		this.stopped = true;
		this.frames.clear();
	}
}
