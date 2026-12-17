import { cn } from "#/lib/utils.ts";

export function ProgressiveBlur({ className }: { className?: string }) {
	return (
		<div
			aria-hidden="true"
			className={cn("ui-progressive-blur pointer-events-none", className)}
		>
			<span />
			<span />
			<span />
			<span />
			<span />
		</div>
	);
}
