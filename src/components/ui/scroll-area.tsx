import { ScrollArea as ScrollAreaPrimitive } from "@base-ui/react/scroll-area";
import type { ReactElement } from "react";
import { cn } from "#/lib/utils.ts";

// Touch keeps the platform's own rubber band. For trackpads, move just the
// viewport at the boundary so scrollTop, the thumb and scroll restoration
// keep their real values. Never intercept normal scrolling or pinch-to-zoom.
function edgeBounce(viewport: HTMLDivElement | null) {
	if (!viewport || !window.matchMedia) return;
	const enabled = window.matchMedia(
		"(pointer: fine) and (prefers-reduced-motion: no-preference)",
	);
	let offset = 0;
	let frame = 0;
	let last = 0;

	const settle = (now: number) => {
		offset *= Math.exp(-Math.max(0, now - last) / 95);
		last = now;
		if (Math.abs(offset) < 0.5 || !enabled.matches) {
			offset = frame = 0;
			viewport.style.translate = "";
			return;
		}
		viewport.style.translate = `0 ${offset}px`;
		frame = requestAnimationFrame(settle);
	};
	const onWheel = (event: WheelEvent) => {
		if (
			!enabled.matches ||
			event.ctrlKey ||
			event.shiftKey ||
			event.deltaMode !== WheelEvent.DOM_DELTA_PIXEL ||
			Math.abs(event.deltaX) >= Math.abs(event.deltaY) ||
			(event.target instanceof Element &&
				event.target.closest(
					"textarea, [contenteditable], .overflow-y-auto, .overflow-auto",
				))
		)
			return;
		const end = viewport.scrollHeight - viewport.clientHeight;
		if (end <= 0) return;
		const atEdge =
			event.deltaY < 0
				? viewport.scrollTop <= 0
				: viewport.scrollTop >= end - 1;
		if (!atEdge) return;

		const limit = Math.min(64, viewport.clientHeight * 0.12);
		const resistance = 1 - Math.abs(offset) / limit;
		offset -=
			Math.sign(event.deltaY) *
			Math.min(limit, Math.abs(event.deltaY) * 0.22) *
			resistance;
		if (!frame) {
			last = performance.now();
			frame = requestAnimationFrame(settle);
		}
	};
	viewport.addEventListener("wheel", onWheel, { passive: true });
	return () => {
		viewport.removeEventListener("wheel", onWheel);
		cancelAnimationFrame(frame);
		viewport.style.translate = "";
	};
}

export function ScrollArea({
	viewport,
	hidden,
	className,
	children,
}: {
	viewport?: ReactElement;
	hidden?: boolean;
	className?: string;
	children: ReactElement;
}) {
	return (
		<ScrollAreaPrimitive.Root
			hidden={hidden}
			className={cn("ui-scroll-area min-h-0 flex-1 overflow-clip", className)}
		>
			<ScrollAreaPrimitive.Viewport
				ref={edgeBounce}
				render={viewport}
				className="ui-scroller h-full overscroll-contain outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/50 pointer-fine:overscroll-y-none motion-reduce:overscroll-y-none"
			>
				<ScrollAreaPrimitive.Content
					style={{ minWidth: 0 }}
					render={children}
				/>
			</ScrollAreaPrimitive.Viewport>
			<ScrollAreaPrimitive.Scrollbar className="group z-30 w-3 p-0.5 opacity-0 transition-opacity duration-200 hover:opacity-100 hover:duration-0 data-scrolling:opacity-100 data-scrolling:duration-0 motion-reduce:transition-none pointer-coarse:pointer-events-none pointer-coarse:w-2">
				<ScrollAreaPrimitive.Thumb className="rounded-full bg-foreground/55 group-hover:bg-foreground/70" />
			</ScrollAreaPrimitive.Scrollbar>
		</ScrollAreaPrimitive.Root>
	);
}
