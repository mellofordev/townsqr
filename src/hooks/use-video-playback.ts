import {
	type ComponentProps,
	useEffect,
	useEffectEvent,
	useRef,
	useState,
} from "react";

export const rates = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];
export const clamp = (value: number, max: number) =>
	Math.min(max, Math.max(0, value));

export function useVideoPlayback(active: boolean) {
	const player = useRef<HTMLElement>(null);
	const video = useRef<
		HTMLVideoElement & { webkitEnterFullscreen?: () => void }
	>(null);
	const hide = useRef<number>(undefined);
	const frame = useRef(1 / 30);
	const [idle, setIdle] = useState(false);
	const [playing, setPlaying] = useState(false);
	const [waiting, setWaiting] = useState(false);
	const [ended, setEnded] = useState(false);
	const [error, setError] = useState(false);
	const [ratio, setRatio] = useState(0);
	const [duration, setDuration] = useState(0);
	const [position, setPosition] = useState(0);
	const [buffered, setBuffered] = useState(0);
	const [volume, setVolume] = useState(1);
	const [rate, setRate] = useState(1);
	const [pip, setPip] = useState(false);
	const [full, setFull] = useState(false);
	const [notice, setNotice] = useState("");
	const pipAvailable = !!document.pictureInPictureEnabled;
	const canExpand =
		document.fullscreenEnabled ||
		"webkitEnterFullscreen" in HTMLVideoElement.prototype;

	function show() {
		window.clearTimeout(hide.current);
		setIdle(false);
		hide.current = window.setTimeout(() => setIdle(true), 2200);
	}
	function toggle() {
		const media = video.current;
		if (!media) return;
		if (media.paused)
			void media.play().catch(() => setNotice("Playback couldn’t start."));
		else media.pause();
	}
	function seek(seconds: number) {
		const media = video.current;
		if (!media || !duration) return;
		media.currentTime = clamp(seconds, duration);
		setPosition(media.currentTime);
	}
	function adjustVolume(value: number) {
		const media = video.current;
		if (!media) return;
		media.volume = clamp(value, 1);
		media.muted = media.volume === 0;
	}
	function mute() {
		const media = video.current;
		if (!media) return;
		if (media.volume === 0) adjustVolume(1);
		else media.muted = !media.muted;
	}
	async function fullscreen() {
		try {
			if (document.fullscreenElement === player.current)
				await document.exitFullscreen();
			else if (document.fullscreenEnabled)
				await player.current?.requestFullscreen();
			else video.current?.webkitEnterFullscreen?.();
		} catch {
			setNotice("Fullscreen is unavailable here.");
		}
	}
	async function picture() {
		try {
			if (document.pictureInPictureElement === video.current)
				await document.exitPictureInPicture();
			else await video.current?.requestPictureInPicture();
		} catch {
			setNotice("Picture-in-picture is unavailable here.");
		}
	}

	useEffect(() => {
		const media = video.current;
		if (!media || !active) return;
		function updateScreen() {
			setFull(document.fullscreenElement === player.current);
		}
		function updatePip() {
			setPip(document.pictureInPictureElement === media);
		}
		document.addEventListener("fullscreenchange", updateScreen);
		media.addEventListener("enterpictureinpicture", updatePip);
		media.addEventListener("leavepictureinpicture", updatePip);
		// Sample the first frames for comma/period stepping, including 24/60 fps clips.
		let request: number | undefined;
		if (media.requestVideoFrameCallback) {
			request = media.requestVideoFrameCallback((_, first) => {
				request = media.requestVideoFrameCallback((_, second) => {
					const seconds =
						(second.mediaTime - first.mediaTime) /
						(second.presentedFrames - first.presentedFrames);
					if (seconds > 0 && seconds < 0.25) frame.current = seconds;
				});
			});
		}
		// Some browsers require a second, explicit press for playback with audio.
		void media.play().catch(() => {});
		return () => {
			window.clearTimeout(hide.current);
			if (request !== undefined) media.cancelVideoFrameCallback(request);
			document.removeEventListener("fullscreenchange", updateScreen);
			media.removeEventListener("enterpictureinpicture", updatePip);
			media.removeEventListener("leavepictureinpicture", updatePip);
			if (document.pictureInPictureElement === media)
				void document.exitPictureInPicture().catch(() => {});
			media.pause();
		};
	}, [active]);
	const shortcut = useEffectEvent((event: KeyboardEvent) => {
		const media = video.current;
		const target = event.target;
		if (
			!media ||
			event.metaKey ||
			event.altKey ||
			event.ctrlKey ||
			event.defaultPrevented ||
			(target instanceof HTMLSelectElement &&
				(event.key.startsWith("Arrow") ||
					event.key === " " ||
					/^\d$/.test(event.key)))
		)
			return;
		const key = event.key.toLowerCase();
		if (key === " " && target instanceof HTMLButtonElement) return;
		if (target instanceof HTMLInputElement && key.startsWith("arrow")) return;
		if (event.shiftKey && key.startsWith("arrow")) {
			if (full) event.stopPropagation();
			return;
		}
		switch (key) {
			case " ":
			case "k":
				toggle();
				break;
			case "arrowleft":
			case "arrowright":
				seek(media.currentTime + (key === "arrowleft" ? -5 : 5));
				break;
			case "j":
			case "l":
				seek(media.currentTime + (key === "j" ? -10 : 10));
				break;
			case "arrowup":
			case "arrowdown":
				adjustVolume(volume + (key === "arrowup" ? 0.05 : -0.05));
				break;
			case "m":
				mute();
				break;
			case "f":
				void fullscreen();
				break;
			case "p":
				if (pipAvailable) void picture();
				break;
			case "<":
			case ">":
				media.playbackRate =
					rates[
						clamp(
							rates.indexOf(media.playbackRate) + (key === ">" ? 1 : -1),
							rates.length - 1,
						)
					] ?? media.playbackRate;
				break;
			case ",":
			case ".":
				media.pause();
				seek(media.currentTime + frame.current * (key === "." ? 1 : -1));
				break;
			default:
				if (!/^\d$/.test(key)) return;
				seek((duration * Number(key)) / 10);
		}
		event.preventDefault();
		event.stopPropagation();
		show();
	});
	useEffect(() => {
		if (!active) return;
		const handle = (event: KeyboardEvent) => shortcut(event);
		window.addEventListener("keydown", handle, true);
		return () => window.removeEventListener("keydown", handle, true);
	}, [active]);

	const events = {
		onLoadedMetadata: (e) => {
			const media = e.currentTarget;
			setRatio(
				media.videoHeight ? media.videoWidth / media.videoHeight : 16 / 9,
			);
			if (Number.isFinite(media.duration)) setDuration(media.duration);
		},
		onDurationChange: (e) => {
			if (Number.isFinite(e.currentTarget.duration))
				setDuration(e.currentTarget.duration);
		},
		onPlay: () => {
			setNotice("");
			setPlaying(true);
			setEnded(false);
			show();
		},
		onWaiting: () => setWaiting(true),
		onPlaying: () => setWaiting(false),
		onPause: () => {
			setPlaying(false);
			setWaiting(false);
		},
		onEnded: () => setEnded(true),
		onTimeUpdate: (e) => {
			const media = e.currentTarget;
			setPosition(media.currentTime);
			if (!media.ended) setEnded(false);
		},
		onVolumeChange: (e) =>
			setVolume(e.currentTarget.muted ? 0 : e.currentTarget.volume),
		onRateChange: (e) => setRate(e.currentTarget.playbackRate),
		onProgress: (e) => {
			const ranges = e.currentTarget.buffered;
			if (ranges.length) setBuffered(ranges.end(ranges.length - 1));
		},
		onError: () => setError(true),
	} satisfies ComponentProps<"video">;
	return {
		player,
		video,
		playing,
		idle,
		waiting,
		ended,
		error,
		ratio,
		duration,
		position,
		buffered,
		volume,
		rate,
		pip,
		full,
		notice,
		pipAvailable,
		canExpand,
		show,
		toggle,
		seek,
		adjustVolume,
		mute,
		fullscreen,
		picture,
		events,
	};
}
