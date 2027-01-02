import { useEffect, useEffectEvent } from "react";
import { Logo } from "#/components/logo.tsx";

export function LogoIntro({ onDone }: { onDone: () => void }) {
	const skip = useEffectEvent(onDone);
	useEffect(() => {
		if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) skip();
	}, []);
	return (
		<output
			aria-label="Setting up your workspace"
			className="fixed inset-0 grid place-items-center overflow-hidden bg-background"
		>
			<div
				className="ob-intro"
				onAnimationEnd={(event) => {
					if (event.target === event.currentTarget) onDone();
				}}
			>
				<Logo className="ob-intro-logo h-auto w-[min(62vw,24rem)]" />
			</div>
		</output>
	);
}
