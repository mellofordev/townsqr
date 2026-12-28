import { cn } from "#/lib/utils.ts";

export function Logo({ className }: { className?: string }) {
	return (
		<img
			src="/logo.webp"
			alt="Townsqr"
			width={512}
			height={512}
			draggable={false}
			className={cn("size-16 shrink-0 select-none", className)}
		/>
	);
}
