import type { CSSProperties } from "react";
import { cn } from "#/lib/utils.ts";

const letters = [
	"M11.4 30.5H16.9",
	"M13.9 25.5V36a2.5 2.5 0 0 0 2.5 2.5",
	"M24.6 30.5a4 4 0 1 1 0 8a4 4 0 1 1 0-8",
	"M32.8 30.5L34.9 38.5L37.1 32.5L39.3 38.5L41.4 30.5",
	"M45.6 38.5V30.5M45.6 34a3.5 3.5 0 0 1 7 0v4.5",
];

export function Logo({
	className,
	draw = false,
}: {
	className?: string;
	draw?: boolean;
}) {
	return (
		<svg
			viewBox="0 0 64 64"
			fill="none"
			stroke="currentColor"
			strokeLinecap="round"
			strokeLinejoin="round"
			aria-hidden="true"
			className={cn("size-8 shrink-0", draw && "ob-mark-draw", className)}
		>
			<rect
				x="3.75"
				y="3.75"
				width="56.5"
				height="56.5"
				rx="15"
				strokeWidth="3.5"
				pathLength={1}
			/>
			{letters.map((d, i) => (
				<path
					key={d}
					d={d}
					strokeWidth="3"
					pathLength={1}
					style={{ "--i": i + 2 } as CSSProperties}
				/>
			))}
		</svg>
	);
}
