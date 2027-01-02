import { logo } from "@townsqr/theme/logo";
import { cn } from "#/lib/utils.ts";

export function Logo({ className }: { className?: string }) {
	return (
		<svg
			role="img"
			aria-label="TownSqr"
			viewBox={logo.viewBox}
			className={cn("h-[30px] w-auto shrink-0 fill-current", className)}
		>
			<path d={logo.path} />
		</svg>
	);
}
