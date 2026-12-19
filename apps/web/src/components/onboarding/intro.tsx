import { useEffect, useEffectEvent } from "react";
import { Logo } from "#/components/brand/logo.tsx";

const introLength = 2250;

export function LogoIntro({ onDone }: { onDone: () => void }) {
	const finish = useEffectEvent(onDone);
	useEffect(() => {
		const reduced = window.matchMedia(
			"(prefers-reduced-motion: reduce)",
		).matches;
		const timer = window.setTimeout(finish, reduced ? 0 : introLength);
		return () => window.clearTimeout(timer);
	}, []);
	return (
		<output
			aria-label="Setting up your workspace"
			className="fixed inset-0 grid place-items-center bg-background"
		>
			<div className="ob-intro relative grid place-items-center">
				<div className="ob-intro-glow absolute size-80 rounded-full" />
				<Logo draw className="relative size-24" />
			</div>
		</output>
	);
}
