import type { ReactNode } from "react";
import { Figure } from "#/components/hairline/figure.tsx";
import drawers from "#/components/hairline/figures/drawers.js";
import mailbox from "#/components/hairline/figures/mailbox.js";
import pegboard from "#/components/hairline/figures/pegboard.js";
import pigeonholes from "#/components/hairline/figures/pigeonholes.js";
import pinboard from "#/components/hairline/figures/pinboard.js";
import type { HairlineFigure } from "#/components/hairline/kernel.js";
import { cn } from "#/lib/utils.ts";

export function EmptyState({
	illustration,
	title,
	children,
	actions,
	className,
}: {
	illustration: ReactNode;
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
			<div className="mb-4">{illustration}</div>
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

function Illustration({ figure }: { figure: HairlineFigure }) {
	return <Figure figure={figure} crop className="w-56" />;
}

export const PostsArt = () => <Illustration figure={pinboard} />;
export const ChannelsArt = () => <Illustration figure={pigeonholes} />;
export const FilesArt = () => <Illustration figure={drawers} />;
export const ActivityArt = () => <Illustration figure={mailbox} />;
export const GraphArt = () => <Illustration figure={pegboard} />;
