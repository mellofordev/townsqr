import { type CSSProperties, useId } from "react";
import { cn } from "#/lib/utils.ts";

export const logoLetters = [
	"M14.69 38.17V27.36H11V25.62H20.52V27.36H16.83V38.17Z",
	"M24.46 38.38Q23.17 38.38 22.14 37.78Q21.11 37.18 20.53 36.11Q19.94 35.05 19.94 33.67Q19.94 32.25 20.54 31.18Q21.13 30.12 22.16 29.52Q23.19 28.92 24.48 28.92Q25.77 28.92 26.8 29.52Q27.83 30.12 28.41 31.18Q29 32.23 29 33.65Q29 35.07 28.41 36.12Q27.81 37.18 26.78 37.78Q25.75 38.38 24.46 38.38ZM24.46 36.54Q25.11 36.54 25.64 36.21Q26.17 35.89 26.49 35.24Q26.81 34.6 26.81 33.65Q26.81 32.7 26.5 32.06Q26.18 31.43 25.65 31.1Q25.13 30.78 24.48 30.78Q23.85 30.78 23.31 31.1Q22.78 31.43 22.45 32.06Q22.13 32.7 22.13 33.65Q22.13 34.6 22.45 35.24Q22.78 35.89 23.31 36.21Q23.83 36.54 24.46 36.54Z",
	"M32.21 38.17 29.55 29.13H31.69L33.53 36.55L33.14 36.54L35.2 29.13H37.6L39.68 36.54H39.29L41.13 29.13H43.27L40.61 38.17H38.39L36.19 30.51H36.63L34.43 38.17Z",
	"M44.45 38.17V29.13H46.35L46.51 30.64Q46.92 29.85 47.69 29.38Q48.46 28.92 49.52 28.92Q50.62 28.92 51.39 29.37Q52.16 29.83 52.58 30.71Q53 31.59 53 32.9V38.17H50.85V33.09Q50.85 31.96 50.35 31.35Q49.85 30.75 48.86 30.75Q48.21 30.75 47.7 31.05Q47.19 31.35 46.9 31.94Q46.6 32.52 46.6 33.34V38.17Z",
];

export function Logo({
	className,
	draw = false,
}: {
	className?: string;
	draw?: boolean;
}) {
	const mask = useId();
	return (
		<svg
			viewBox="0 0 64 64"
			fill="currentColor"
			aria-hidden="true"
			className={cn("size-8 shrink-0", draw && "ob-mark-draw", className)}
		>
			<mask
				id={mask}
				maskUnits="userSpaceOnUse"
				x="0"
				y="0"
				width="64"
				height="64"
			>
				<rect width="64" height="64" fill="#fff" />
				{logoLetters.map((d, i) => (
					<path
						key={d}
						d={d}
						fill="#000"
						style={{ "--i": i } as CSSProperties}
					/>
				))}
			</mask>
			<rect width="64" height="64" mask={`url(#${mask})`} />
		</svg>
	);
}
