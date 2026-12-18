import {
	ArrowCounterClockwiseIcon,
	ArrowsInSimpleIcon,
	ArrowsOutSimpleIcon,
	CircleNotchIcon,
	PauseIcon,
	PictureInPictureIcon,
	PlayIcon,
	SpeakerHighIcon,
	SpeakerLowIcon,
	SpeakerSlashIcon,
} from "@phosphor-icons/react";
import { useEffect, useEffectEvent, useRef, useState } from "react";

const playbackIcons = {
	Replay: ArrowCounterClockwiseIcon,
	Pause: PauseIcon,
	Play: PlayIcon,
};

function playbackLabel(ended: boolean, playing: boolean) {
	if (ended) return "Replay";
	return playing ? "Pause" : "Play";
}

function volumeIcon(volume: number) {
	if (volume === 0) return SpeakerSlashIcon;
	return volume < 0.5 ? SpeakerLowIcon : SpeakerHighIcon;
}

const rates = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];
const clamp = (value: number, max: number) => Math.min(max, Math.max(0, value));

function time(seconds: number) {
	const whole = Math.floor(seconds);
	const hours = Math.floor(whole / 3600);
	const minutes = String(Math.floor(whole / 60) % 60).padStart(2, "0");
	return `${hours ? `${hours}:` : ""}${minutes}:${String(whole % 60).padStart(2, "0")}`;
}

type PlayerProps = {
	src: string;
	name: string;
	rect: { width: number; height: number };
	active: boolean;
};

function Loading() {
	return (
		<output className="ui-player-loading">
			<CircleNotchIcon size={28} className="motion-safe:animate-spin" />
			<span className="sr-only">Loading video</span>
		</output>
	);
}

function Timeline({
	position,
	duration,
	buffered,
	seek,
}: {
	position: number;
	duration: number;
	buffered: number;
	seek: (seconds: number) => void;
}) {
	const [hover, setHover] = useState<number | null>(null);
	const fraction = (seconds: number) =>
		duration ? clamp(seconds / duration, 1) : 0;
	return (
		<div className="ui-player-track">
			<span className="ui-player-rail">
				<span
					className="ui-player-buffer"
					style={{ transform: `scaleX(${fraction(buffered)})` }}
				/>
				<span
					className="ui-player-fill"
					style={{ transform: `scaleX(${fraction(position)})` }}
				/>
			</span>
			<input
				type="range"
				aria-label="Seek"
				aria-valuetext={time(position)}
				min={0}
				max={duration}
				step="any"
				value={position}
				onChange={(event) => seek(event.currentTarget.valueAsNumber)}
				onPointerMove={(event) => {
					if (event.pointerType !== "mouse" || !duration) return;
					const { left, width } = event.currentTarget.getBoundingClientRect();
					setHover(clamp((event.clientX - left) / width, 1));
				}}
				onPointerLeave={() => setHover(null)}
			/>
			{hover !== null && (
				<span
					aria-hidden="true"
					className="ui-player-hint"
					style={{ left: `${hover * 100}%` }}
				>
					{time(hover * duration)}
				</span>
			)}
		</div>
	);
}

export function VideoPlayer({ src, name, rect, active }: PlayerProps) {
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
	if (error)
		return (
			<p role="alert" className="max-w-xs text-center text-sm text-white/80">
				This video can’t play here. Use Download to open it on your device.
			</p>
		);
	// Fit the footage first. Portrait clips keep their height while the
	// controls use a widescreen frame, capped by the available slide width.
	const portrait = ratio > 0 && ratio < 1;
	const height = ratio
		? Math.min(rect.height, rect.width / ratio)
		: rect.height;
	const frameRatio = portrait ? 16 / 9 : ratio;
	const width = Math.min(rect.width, Math.max(300, height * frameRatio));
	const level = volume === 0 ? "Unmute" : "Mute";
	const Expand = full ? ArrowsInSimpleIcon : ArrowsOutSimpleIcon;
	const Sound = volumeIcon(volume);
	const replay = playbackLabel(ended, playing);
	const Playback = playbackIcons[replay];
	return (
		<>
			{active && !ratio && <Loading />}
			<section
				ref={player}
				aria-label="Video player"
				data-loading={!ratio ? "" : undefined}
				data-portrait={portrait ? "" : undefined}
				className="ui-player yarl__slide_wrapper"
				data-idle={playing && idle ? "" : undefined}
				style={full ? undefined : { width, height }}
				onPointerMove={show}
				onPointerDown={show}
				onFocus={show}
			>
				{/* biome-ignore lint/a11y/useMediaCaption: Uploaded clips may contain embedded tracks but the composer has no separate caption files. */}
				<video
					ref={video}
					src={src}
					playsInline
					preload={active ? "metadata" : "none"}
					aria-label={name}
					onLoadedMetadata={(e) => {
						const media = e.currentTarget;
						setRatio(
							media.videoHeight ? media.videoWidth / media.videoHeight : 16 / 9,
						);
						if (Number.isFinite(media.duration)) setDuration(media.duration);
					}}
					onDurationChange={(e) => {
						if (Number.isFinite(e.currentTarget.duration))
							setDuration(e.currentTarget.duration);
					}}
					onPlay={() => {
						setNotice("");
						setPlaying(true);
						setEnded(false);
						show();
					}}
					onWaiting={() => setWaiting(true)}
					onPlaying={() => setWaiting(false)}
					onPause={() => {
						setPlaying(false);
						setWaiting(false);
					}}
					onEnded={() => setEnded(true)}
					onTimeUpdate={(e) => {
						const media = e.currentTarget;
						setPosition(media.currentTime);
						if (!media.ended) setEnded(false);
					}}
					onVolumeChange={(e) =>
						setVolume(e.currentTarget.muted ? 0 : e.currentTarget.volume)
					}
					onRateChange={(e) => setRate(e.currentTarget.playbackRate)}
					onProgress={(e) => {
						const ranges = e.currentTarget.buffered;
						if (ranges.length) setBuffered(ranges.end(ranges.length - 1));
					}}
					onError={() => setError(true)}
				/>
				<button
					type="button"
					className="ui-player-surface"
					aria-label={`${replay} video`}
					onClick={toggle}
				/>
				{active && playing && waiting && ratio > 0 && <Loading />}
				{notice && (
					<p
						role="alert"
						className="absolute top-3 rounded-lg bg-black/70 px-3 py-2 text-sm text-white"
					>
						{notice}
					</p>
				)}
				<fieldset
					className="ui-player-controls"
					aria-label="Playback controls"
					onPointerDown={(event) => event.stopPropagation()}
					onKeyDown={(event) => {
						if (event.key !== "Escape" && !event.shiftKey)
							event.stopPropagation();
					}}
				>
					<button
						type="button"
						aria-label={replay}
						title={`${replay} (K)`}
						onClick={toggle}
					>
						<Playback weight="fill" />
					</button>
					<div className="ui-player-audio">
						<button
							type="button"
							aria-label={level}
							title={`${level} (M)`}
							onClick={mute}
						>
							<Sound weight="fill" />
						</button>
						<label className="ui-player-track">
							<span className="sr-only">Volume</span>
							<span className="ui-player-rail">
								<span
									className="ui-player-fill"
									style={{ transform: `scaleX(${volume})` }}
								/>
							</span>
							<input
								type="range"
								aria-valuetext={`${Math.round(volume * 100)}%`}
								min={0}
								max={1}
								step={0.01}
								value={volume}
								onChange={(event) =>
									adjustVolume(event.currentTarget.valueAsNumber)
								}
							/>
						</label>
					</div>
					<span className="ui-player-time">{time(position)}</span>
					<Timeline
						position={position}
						duration={duration}
						buffered={buffered}
						seek={seek}
					/>
					<span className="ui-player-time ui-player-remaining">
						−{time(Math.ceil(Math.max(0, duration - position)))}
					</span>
					<label className="ui-player-speed">
						<span aria-hidden="true">{rate}×</span>
						<select
							aria-label="Playback speed"
							value={rate}
							onChange={(e) => {
								if (video.current)
									video.current.playbackRate = Number(e.currentTarget.value);
							}}
						>
							{rates.map((value) => (
								<option key={value} value={value}>
									{value}×
								</option>
							))}
						</select>
					</label>
					{pipAvailable && (
						<button
							className="ui-player-pip"
							type="button"
							aria-label={
								pip ? "Exit picture-in-picture" : "Picture-in-picture"
							}
							title="Picture-in-picture (P)"
							aria-pressed={pip}
							onClick={() => void picture()}
						>
							<PictureInPictureIcon weight="bold" />
						</button>
					)}
					{canExpand && (
						<button
							type="button"
							aria-label={full ? "Exit video fullscreen" : "Video fullscreen"}
							title="Fullscreen (F)"
							onClick={() => void fullscreen()}
						>
							<Expand weight="bold" />
						</button>
					)}
				</fieldset>
			</section>
		</>
	);
}
