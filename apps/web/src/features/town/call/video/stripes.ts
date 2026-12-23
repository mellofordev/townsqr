// Four data lanes and one XOR repair lane. Keep messages below 16 KiB,
// including on key frames. A group needs only four distinct packets.
const dataLanes = 4;
export const helperCount = dataLanes + 1;
const block = 12 * 1024;
const header = 12;
export const frameLimit = 512 * 1024;
const groupBytes = block * dataLanes;

export function pieceWidth(size: number, index: number) {
	const remaining = size - Math.floor(index / helperCount) * groupBytes;
	return Math.min(block, Math.ceil(remaining / dataLanes));
}

function xor(target: Uint8Array, source: Uint8Array) {
	for (let i = 0; i < source.length; i++)
		target[i] = (target[i] ?? 0) ^ (source[i] ?? 0);
}

export function stripe(
	data: Uint8Array,
	session: number,
	seq: number,
	send: (lane: number, packet: ArrayBuffer) => void,
) {
	if (!data.length || data.length > frameLimit)
		throw new Error("Invalid video frame size");
	for (let start = 0; start < data.length; start += groupBytes) {
		const width = Math.min(block, Math.ceil((data.length - start) / dataLanes));
		const parity = new Uint8Array(width);
		for (let lane = 0; lane < helperCount; lane++) {
			const packet = new ArrayBuffer(header + width);
			const fields = new DataView(packet);
			fields.setUint32(0, session);
			fields.setUint32(4, seq);
			fields.setUint32(8, (start / groupBytes) * helperCount + lane);
			const bytes = new Uint8Array(packet, header);
			if (lane === dataLanes) bytes.set(parity);
			else {
				const offset = start + lane * width;
				bytes.set(data.subarray(offset, offset + width));
				xor(parity, bytes);
			}
			send(lane, packet);
		}
	}
}

export function parsePiece(packet: ArrayBuffer) {
	if (packet.byteLength <= header || packet.byteLength > header + block) return;
	const fields = new DataView(packet);
	const index = fields.getUint32(8);
	if (index >= Math.ceil(frameLimit / groupBytes) * helperCount) return;
	return {
		session: fields.getUint32(0),
		seq: fields.getUint32(4),
		index,
		lane: index % helperCount,
		bytes: new Uint8Array(packet, header),
	};
}

export function assemble(length: number, pieces: Map<number, Uint8Array>) {
	if (length < 1 || length > frameLimit || !Number.isInteger(length)) return;
	const groups = Math.ceil(length / groupBytes);
	if (pieces.size < groups * dataLanes) return;
	const data = new Uint8Array(length);
	for (let group = 0; group < groups; group++) {
		const start = group * groupBytes;
		const width = pieceWidth(length, group * helperCount);
		let missing = -1;
		for (let lane = 0; lane < dataLanes; lane++) {
			const bytes = pieces.get(group * helperCount + lane);
			if (bytes?.length !== width) {
				if (missing >= 0) return;
				missing = lane;
				continue;
			}
			const offset = start + lane * width;
			if (offset < length) data.set(bytes.subarray(0, length - offset), offset);
		}
		if (missing < 0) continue;
		const parity = pieces.get(group * helperCount + dataLanes);
		if (parity?.length !== width) return;
		const repair = parity.slice();
		for (let lane = 0; lane < dataLanes; lane++) {
			const offset = start + lane * width;
			if (lane !== missing) xor(repair, data.subarray(offset, offset + width));
		}
		const offset = start + missing * width;
		if (offset < length) data.set(repair.subarray(0, length - offset), offset);
	}
	return data;
}

// The digest travels directly from the authenticated presenter, never via
// a helper. Verify the reassembled bytes before handing them to WebCodecs.
export async function fingerprint(bytes: Uint8Array<ArrayBuffer>) {
	const digest = await crypto.subtle.digest("SHA-256", bytes);
	return btoa(String.fromCharCode(...new Uint8Array(digest)));
}
