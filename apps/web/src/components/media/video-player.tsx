import { useState } from "react";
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
} from "#/components/icons.tsx";
import { clamp, rates, useVideoPlayback } from "#/hooks/use-video-playback.ts";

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
	const playback = useVideoPlayback(active);
	const { ratio, volume, full, playing, position, duration } = playback;
	if (playback.error)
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
	const replay = playbackLabel(playback.ended, playing);
	const Playback = playbackIcons[replay];
	return (
		<>
			{active && !ratio && <Loading />}
			<section
				ref={playback.player}
				aria-label="Video player"
				data-loading={!ratio ? "" : undefined}
				data-portrait={portrait ? "" : undefined}
				className="ui-player yarl__slide_wrapper"
				data-idle={playing && playback.idle ? "" : undefined}
				style={full ? undefined : { width, height }}
				onPointerMove={playback.show}
				onPointerDown={playback.show}
				onFocus={playback.show}
			>
				<video
					ref={playback.video}
					src={src}
					playsInline
					preload={active ? "metadata" : "none"}
					aria-label={name}
					{...playback.events}
				/>
				<button
					type="button"
					className="ui-player-surface"
					aria-label={`${replay} video`}
					onClick={playback.toggle}
				/>
				{active && playing && playback.waiting && ratio > 0 && <Loading />}
				{playback.notice && (
					<p
						role="alert"
						className="absolute top-3 rounded-lg bg-black/70 px-3 py-2 text-sm text-white"
					>
						{playback.notice}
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
						onClick={playback.toggle}
					>
						<Playback weight="fill" />
					</button>
					<div className="ui-player-audio">
						<button
							type="button"
							aria-label={level}
							title={`${level} (M)`}
							onClick={playback.mute}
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
									playback.adjustVolume(event.currentTarget.valueAsNumber)
								}
							/>
						</label>
					</div>
					<span className="ui-player-time">{time(position)}</span>
					<Timeline
						position={position}
						duration={duration}
						buffered={playback.buffered}
						seek={playback.seek}
					/>
					<span className="ui-player-time ui-player-remaining">
						−{time(Math.ceil(Math.max(0, duration - position)))}
					</span>
					<label className="ui-player-speed">
						<span aria-hidden="true">{playback.rate}×</span>
						<select
							aria-label="Playback speed"
							value={playback.rate}
							onChange={(e) => {
								if (playback.video.current)
									playback.video.current.playbackRate = Number(
										e.currentTarget.value,
									);
							}}
						>
							{rates.map((value) => (
								<option key={value} value={value}>
									{value}×
								</option>
							))}
						</select>
					</label>
					{playback.pipAvailable && (
						<button
							className="ui-player-pip"
							type="button"
							aria-label={
								playback.pip ? "Exit picture-in-picture" : "Picture-in-picture"
							}
							title="Picture-in-picture (P)"
							aria-pressed={playback.pip}
							onClick={() => void playback.picture()}
						>
							<PictureInPictureIcon weight="bold" />
						</button>
					)}
					{playback.canExpand && (
						<button
							type="button"
							aria-label={full ? "Exit video fullscreen" : "Video fullscreen"}
							title="Fullscreen (F)"
							onClick={() => void playback.fullscreen()}
						>
							<Expand weight="bold" />
						</button>
					)}
				</fieldset>
			</section>
		</>
	);
}
