import { useEffect, useEffectEvent, useRef, useState } from "react";
import building from "./logo-painting/building.webp";
import drawing from "./logo-painting/drawing.webp";
import painting from "./logo-painting/painting.webp";
import { createLogoPainting } from "./logo-painting/scene.ts";

const introLength = 6950;

async function loadImage(src: string) {
	const image = new Image();
	image.src = src;
	await image.decode();
	return image;
}

export function LogoIntro({ onDone }: { onDone: () => void }) {
	const finish = useEffectEvent(onDone);
	const [started, setStarted] = useState(false);
	const canvas = useRef<HTMLCanvasElement>(null);

	useEffect(() => {
		if (window.matchMedia("(prefers-reduced-motion: reduce)").matches)
			return finish();
		let live = true;
		let frame = 0;
		Promise.all([drawing, building, painting].map(loadImage)).then(
			([drawn, built, painted]) => {
				if (!live || !canvas.current || !drawn || !built || !painted) return;
				const draw = createLogoPainting(canvas.current, {
					drawing: drawn,
					building: built,
					painting: painted,
				});
				if (!draw) return finish();
				let start: number | undefined;
				const tick = (now: number) => {
					start ??= now;
					if (now - start >= introLength) return finish();
					draw((now - start) / 1000);
					frame = requestAnimationFrame(tick);
				};
				frame = requestAnimationFrame(tick);
				setStarted(true);
			},
			() => live && finish(),
		);
		return () => {
			live = false;
			cancelAnimationFrame(frame);
		};
	}, []);

	return (
		<output
			aria-label="Setting up your workspace"
			data-started={started || undefined}
			className="ob-intro fixed inset-0 grid place-items-center overflow-hidden bg-background"
		>
			<div className="ob-intro-tile">
				<canvas ref={canvas} className="block size-[min(62vmin,36rem)]" />
			</div>
		</output>
	);
}
