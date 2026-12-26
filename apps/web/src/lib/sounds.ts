let context: AudioContext | null = null;

// Browsers only start audio after the page has been interacted with.
function unlock() {
	if (typeof AudioContext === "undefined") return;
	context ??= new AudioContext();
	void context.resume();
}

if (typeof window !== "undefined") {
	window.addEventListener("pointerdown", unlock, { capture: true });
	window.addEventListener("keydown", unlock, { capture: true });
}

const notes = {
	notification: [
		[0, 880],
		[0.11, 1318.5],
	],
	join: [
		[0, 523.25],
		[0.09, 783.99],
	],
	leave: [
		[0, 783.99],
		[0.09, 523.25],
	],
	ring: [
		[0, 659.25],
		[0.12, 830.61],
		[0.24, 987.77],
		[0.6, 659.25],
		[0.72, 830.61],
		[0.84, 987.77],
	],
} as const;

export type Sound = keyof typeof notes;

function ready() {
	return context?.state === "running" ? context : null;
}

export function playSound(sound: Sound) {
	const audio = ready();
	if (!audio) return;
	const start = audio.currentTime;
	for (const [offset, frequency] of notes[sound]) {
		const tone = audio.createOscillator();
		const gain = audio.createGain();
		tone.type = "sine";
		tone.frequency.value = frequency;
		gain.gain.setValueAtTime(0.0001, start + offset);
		gain.gain.exponentialRampToValueAtTime(0.12, start + offset + 0.012);
		gain.gain.exponentialRampToValueAtTime(0.0001, start + offset + 0.4);
		tone.connect(gain).connect(audio.destination);
		tone.start(start + offset);
		tone.stop(start + offset + 0.45);
	}
}

// Every open tab hears about the same event. Whichever takes the lock plays,
// and holding it folds a burst into one sound.
export function playInOneTab(sound: Sound, holdMs = 1500) {
	if (!ready()) return;
	if (!navigator.locks) return playSound(sound);
	void navigator.locks.request(
		`townsqr:sound:${sound}`,
		{ ifAvailable: true },
		async (lock) => {
			if (!lock) return;
			playSound(sound);
			await new Promise((resolve) => setTimeout(resolve, holdMs));
		},
	);
}

// Rings in one tab until stopped or the time runs out.
export function startRinging(timeoutMs: number) {
	let stopped = false;
	let release = () => {};
	const ring = async () => {
		const done = new Promise<void>((resolve) => {
			release = resolve;
		});
		playSound("ring");
		const timer = setInterval(() => playSound("ring"), 2500);
		const limit = setTimeout(release, timeoutMs);
		await done;
		clearInterval(timer);
		clearTimeout(limit);
	};
	if (navigator.locks)
		void navigator.locks.request(
			"townsqr:sound:ringing",
			{ ifAvailable: true },
			(lock) => (lock && !stopped ? ring() : undefined),
		);
	else void ring();
	return () => {
		stopped = true;
		release();
	};
}
