import type { ReactNode } from "react";
import { cn } from "#/lib/utils.ts";

// Opens and closes in place. Two of these changing together share a duration
// and curve, so what one gives up the other takes and the page stays still.
export function Reveal({
	open,
	entering = false,
	children,
}: {
	open: boolean;
	// Grow in when mounted, rather than starting open.
	entering?: boolean;
	children: ReactNode;
}) {
	return (
		<div
			inert={!open}
			className={cn(
				"grid grid-cols-[minmax(0,1fr)] transition-[grid-template-rows,opacity] duration-[240ms] ease-(--ui-ease-out) motion-reduce:transition-opacity",
				open ? "grid-rows-[1fr]" : "grid-rows-[0fr] opacity-0",
				entering && "starting:grid-rows-[0fr] starting:opacity-0",
			)}
		>
			<div className="-mx-2 min-h-0 overflow-hidden px-2">{children}</div>
		</div>
	);
}
