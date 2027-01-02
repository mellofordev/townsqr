import type { ReactNode } from "react";

// Hangs a child off its parent's line. The parent sets --trunk, the line's
// offset, and --indent, where the child starts.
export function Branch({
	last,
	reach = "h-8",
	children,
}: {
	last: boolean;
	reach?: string;
	children: ReactNode;
}) {
	return (
		<div className="relative pt-4 pl-(--indent)">
			{!last && (
				<span
					aria-hidden="true"
					className="absolute inset-y-0 left-[calc(var(--trunk)-0.5px)] w-px bg-(--thread)"
				/>
			)}
			<span
				aria-hidden="true"
				className={`absolute top-0 left-[calc(var(--trunk)-0.5px)] w-[calc(var(--indent)-var(--trunk)-4px)] rounded-bl-[10px] border-b border-l border-(--thread) ${reach}`}
			/>
			{children}
		</div>
	);
}
