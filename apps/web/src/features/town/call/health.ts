export type CallHealth = { talking: boolean; poor: boolean };

const listenEvery = 400;
const sampleEvery = 5;
const sampledLinks = 6;
const speechLevel = 0.02;
const speechHold = 1200;
const maxLoss = 0.08;
const maxRoundTrip = 0.5;
const samplesToSwitch = 2;

type AudioStats = Partial<{
	type: string;
	audioLevel: number;
	fractionLost: number;
	roundTripTime: number;
	packetsLost: number;
	packetsReceived: number;
}>;

type Received = { lost: number; total: number };

export function steady(samples = samplesToSwitch) {
	let current = false;
	let streak = 0;
	return (next: boolean) => {
		streak = next === current ? 0 : streak + 1;
		if (streak >= samples) {
			current = next;
			streak = 0;
		}
		return current;
	};
}

const audioSender = (link: RTCPeerConnection) =>
	link.getSenders().find((sender) => sender.track?.kind === "audio");
const audioReceiver = (link: RTCPeerConnection) =>
	link.getReceivers().find((receiver) => receiver.track.kind === "audio");

async function read(source?: {
	getStats: () => Promise<RTCStatsReport>;
}): Promise<AudioStats[]> {
	if (!source) return [];
	return [...(await source.getStats()).values()];
}

export function watchHealth(
	links: () => RTCPeerConnection[],
	onChange: (health: CallHealth) => void,
) {
	const heard = new WeakMap<RTCRtpReceiver, number>();
	const received = new WeakMap<RTCPeerConnection, Received>();
	const settle = steady();
	let health: CallHealth = { talking: false, poor: false };
	let lastSpeech = Number.NEGATIVE_INFINITY;
	let ticks = 0;
	let busy = false;
	let stopped = false;

	function othersTalking(connected: RTCPeerConnection[]) {
		let talking = false;
		for (const link of connected) {
			const receiver = audioReceiver(link);
			const source = receiver?.getSynchronizationSources()[0];
			if (!receiver || !source) continue;
			// The browser keeps reporting the last packet after audio stops.
			const fresh = heard.get(receiver) !== source.rtpTimestamp;
			heard.set(receiver, source.rtpTimestamp);
			if (fresh && (source.audioLevel ?? 0) > speechLevel) talking = true;
		}
		return talking;
	}

	async function selfTalking([link]: RTCPeerConnection[]) {
		const stats = link ? await read(audioSender(link)) : [];
		return stats.some(
			(item) =>
				item.type === "media-source" && (item.audioLevel ?? 0) > speechLevel,
		);
	}

	async function struggling(link: RTCPeerConnection) {
		if (link.connectionState !== "connected") return true;
		const [sent, incoming] = await Promise.all([
			read(audioSender(link)),
			read(audioReceiver(link)),
		]);
		const remote = sent.find((item) => item.type === "remote-inbound-rtp");
		const inbound = incoming.find((item) => item.type === "inbound-rtp");
		const lost = inbound?.packetsLost ?? 0;
		const total = lost + (inbound?.packetsReceived ?? 0);
		const before = received.get(link) ?? { lost, total };
		received.set(link, { lost, total });
		const loss = (lost - before.lost) / Math.max(1, total - before.total);
		return (
			loss > maxLoss ||
			(remote?.fractionLost ?? 0) > maxLoss ||
			(remote?.roundTripTime ?? 0) > maxRoundTrip
		);
	}

	async function poorNetwork() {
		if (navigator.onLine === false) return true;
		const sampled = links()
			.filter((link) =>
				["connected", "disconnected", "failed"].includes(link.connectionState),
			)
			.slice(0, sampledLinks);
		if (!sampled.length) return false;
		const results = await Promise.all(sampled.map(struggling));
		return results.filter(Boolean).length * 2 >= results.length;
	}

	async function check() {
		const connected = links().filter(
			(link) => link.connectionState === "connected",
		);
		if (othersTalking(connected) || (await selfTalking(connected)))
			lastSpeech = performance.now();
		const talking = performance.now() - lastSpeech < speechHold;
		const poor =
			ticks++ % sampleEvery ? health.poor : settle(await poorNetwork());
		if (stopped || (talking === health.talking && poor === health.poor)) return;
		health = { talking, poor };
		onChange(health);
	}

	const timer = setInterval(() => {
		if (busy) return;
		busy = true;
		check()
			.catch(() => {})
			.finally(() => {
				busy = false;
			});
	}, listenEvery);
	return () => {
		stopped = true;
		clearInterval(timer);
	};
}
