import {
	type CSSProperties,
	useEffect,
	useEffectEvent,
	useRef,
	useState,
} from "react";
import { logoLetters } from "#/components/logo.tsx";
import { TownLife } from "./town-life.tsx";
import townSquare from "./town-square.webp";

const introLength = 5450;

export function LogoIntro({ onDone }: { onDone: () => void }) {
	const finish = useEffectEvent(onDone);
	const [started, setStarted] = useState(false);
	const painting = useRef<HTMLImageElement>(null);

	useEffect(() => {
		if (window.matchMedia("(prefers-reduced-motion: reduce)").matches)
			return finish();
		let live = true;
		painting.current?.decode().then(
			() => live && setStarted(true),
			() => live && finish(),
		);
		return () => {
			live = false;
		};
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
			<div className="ob-intro-scene absolute inset-0">
				<div className="ob-intro-painting">
					<img
						ref={painting}
						src={townSquare}
						alt=""
						width={1485}
						height={1059}
						className="size-full"
					/>
					<TownLife />
				</div>
			</div>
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
