import join from "#/assets/sounds/join.mp3";
import leave from "#/assets/sounds/leave.mp3";
import message from "#/assets/sounds/message.mp3";
import mute from "#/assets/sounds/mute.mp3";
import notification from "#/assets/sounds/notification.mp3";
import ring from "#/assets/sounds/ring.mp3";
import unmute from "#/assets/sounds/unmute.mp3";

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

const sounds = {
	notification: { url: notification, volume: 0.45 },
	message: { url: message, volume: 0.45 },
	join: { url: join, volume: 0.8 },
	leave: { url: leave, volume: 0.8 },
	mute: { url: mute, volume: 0.6 },
	unmute: { url: unmute, volume: 0.6 },
	ring: { url: ring, volume: 0.5 },
};

export type Sound = keyof typeof sounds;

const clips = new Map<Sound, Promise<AudioBuffer>>();

function load(audio: AudioContext, sound: Sound) {
	let clip = clips.get(sound);
	if (!clip) {
		clip = fetch(sounds[sound].url)
			.then((response) => response.arrayBuffer())
			.then((data) => audio.decodeAudioData(data));
		clip.catch(() => clips.delete(sound));
		clips.set(sound, clip);
	}
	return clip;
}

function ready() {
	return context?.state === "running" ? context : null;
}

async function play(sound: Sound, loop: boolean, cancelled?: () => boolean) {
	const audio = ready();
	if (!audio) return;
	const buffer = await load(audio, sound).catch(() => null);
	if (!buffer || cancelled?.()) return;
	const source = audio.createBufferSource();
	const gain = audio.createGain();
	source.buffer = buffer;
	source.loop = loop;
	gain.gain.value = sounds[sound].volume;
	source.connect(gain).connect(audio.destination);
	source.start();
	return () => {
		gain.gain.setTargetAtTime(0, audio.currentTime, 0.03);
		source.stop(audio.currentTime + 0.2);
	};
}

export function playSound(sound: Sound) {
	void play(sound, false);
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
		const limit = setTimeout(release, timeoutMs);
		const silence = await play("ring", true, () => stopped);
		await done;
		clearTimeout(limit);
		silence?.();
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
