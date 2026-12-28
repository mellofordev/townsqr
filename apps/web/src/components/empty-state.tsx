import type { ReactNode } from "react";
import { cn } from "#/lib/utils.ts";

type Painting = "posts" | "channels" | "files" | "activity" | "graph";

export function EmptyState({
	painting,
	title,
	children,
	actions,
	className,
}: {
	painting: Painting;
	title: ReactNode;
	children?: ReactNode;
	actions?: ReactNode;
	className?: string;
}) {
	return (
		<div
			className={cn(
				"m-auto flex w-full max-w-[22rem] flex-col items-start px-6 py-16 text-left",
				className,
			)}
		>
			<img
				src={`/paintings/${painting}.webp`}
				alt=""
				width={720}
				height={540}
				draggable={false}
				className="mb-5 h-auto w-60 select-none"
			/>
			<h2 className="text-body font-semibold tracking-[-0.01em] text-foreground">
				{title}
			</h2>
			{children && (
				<p className="mt-1.5 text-sm leading-relaxed text-pretty text-muted-foreground">
					{children}
				</p>
			)}
			{actions && (
				<div className="mt-5 flex flex-wrap items-center gap-2">{actions}</div>
			)}
		</div>
	);
}
