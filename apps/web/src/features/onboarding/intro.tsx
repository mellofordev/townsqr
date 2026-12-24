import { type CSSProperties, useEffect, useEffectEvent, useState } from "react";
import { logoLetters } from "#/components/logo.tsx";

const startTimeout = 1200;
const introLength = 5450;

export function LogoIntro({ onDone }: { onDone: () => void }) {
	const finish = useEffectEvent(onDone);
	const [started, setStarted] = useState(false);

	useEffect(() => {
		if (window.matchMedia("(prefers-reduced-motion: reduce)").matches)
			return finish();
		const timer = window.setTimeout(() => setStarted(true), startTimeout);
		return () => window.clearTimeout(timer);
	}, []);

	useEffect(() => {
		if (!started) return;
		const timer = window.setTimeout(finish, introLength);
		return () => window.clearTimeout(timer);
	}, [started]);

	return (
		<output
			aria-label="Setting up your workspace"
			data-started={started || undefined}
			className="ob-intro fixed inset-0 overflow-hidden bg-background"
		>
			<video
				className="ob-intro-video absolute inset-0 size-full object-cover"
				autoPlay
				muted
				loop
				playsInline
				preload="auto"
				onPlaying={() => setStarted(true)}
			>
				<source src="/onboarding/wave.webm" type="video/webm" />
				<source src="/onboarding/wave.mp4" type="video/mp4" />
			</video>
			<svg
				viewBox="0 0 64 64"
				fill="#fff"
				aria-hidden="true"
				className="ob-intro-word absolute top-1/2 left-1/2 size-(--ob-mark) -translate-1/2"
			>
				{logoLetters.map((d, i) => (
					<path key={d} d={d} style={{ "--i": i } as CSSProperties} />
				))}
			</svg>
		</output>
	);
}
