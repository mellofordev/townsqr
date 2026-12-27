import { type CSSProperties, useEffect, useRef, useState } from "react";
import { cn } from "#/lib/utils.ts";
import { type HairlineFigure, HL } from "./kernel.js";

export function Figure({
	figure,
	className,
	crop = false,
}: {
	figure: HairlineFigure;
	className?: string;
	crop?: boolean;
}) {
	const stage = useRef<HTMLDivElement>(null);
	const [trim, setTrim] = useState<CSSProperties>();
	useEffect(() => {
		const element = stage.current;
		// The kernel's loop sleeps off screen through IntersectionObserver.
		if (!element || typeof IntersectionObserver === "undefined") return;
		HL.inject(document);
		const svg = HL.mk(
			"svg",
			{ viewBox: "0 0 400 320", "aria-hidden": "true" },
			element,
		);
		const read = { textContent: "rest" as string | null };
		const handle = figure.mount(
			{ stage: element, svg, read },
			figure.range[1] ?? 0,
		);
		// The drawing sits centred in its 400 × 320 frame. Cropped, the box gives up
		// the empty frame around the rest pose, so the drawing lines up with its text.
		const frame = crop
			? requestAnimationFrame(() => {
					const box = svg.getBBox();
					const scale = element.clientWidth / 400;
					setTrim({
						marginLeft: -box.x * scale,
						marginTop: -Math.max(0, box.y - 8) * scale,
						marginBottom: -Math.max(0, 320 - box.y - box.height - 36) * scale,
					});
				})
			: 0;
		return () => {
			cancelAnimationFrame(frame);
			handle.destroy();
			svg.remove();
		};
	}, [figure, crop]);
	return (
		<div
			ref={stage}
			role="img"
			aria-label={figure.means}
			data-hairline={figure.name}
			style={crop && !trim ? { visibility: "hidden" } : trim}
			className={cn("aspect-[5/4]", className)}
		/>
	);
}
