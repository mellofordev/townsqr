import type { ReactNode } from "react";
import { Figure } from "#/components/hairline/figure.tsx";
import drawers from "#/components/hairline/figures/drawers.js";
import mailbox from "#/components/hairline/figures/mailbox.js";
import pegboard from "#/components/hairline/figures/pegboard.js";
import pigeonholes from "#/components/hairline/figures/pigeonholes.js";
import type { HairlineFigure } from "#/components/hairline/kernel.js";
import {
	MegaphoneIcon,
	RocketLaunchIcon,
	SparkleIcon,
} from "#/components/icons.tsx";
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

const samplePosts = [
	{
		icon: MegaphoneIcon,
		title: "Weekly update",
		meta: "Posted 2d ago",
		className:
			"top-6 left-0 -rotate-[7deg] group-hover:-translate-x-1 group-hover:-rotate-[9deg]",
	},
	{
		icon: RocketLaunchIcon,
		title: "Launch plan",
		meta: "Posted 5h ago",
		className:
			"top-0 left-[6.5rem] z-10 -rotate-[2deg] group-hover:-translate-y-1",
	},
	{
		icon: SparkleIcon,
		title: "Design review",
		meta: "Posted 1w ago",
		className:
			"top-5 left-[13rem] rotate-[5deg] group-hover:translate-x-1 group-hover:rotate-[7deg]",
	},
];

export function PostsArt() {
	return (
		<div
			aria-hidden="true"
			className="group -mx-6 -mt-6 px-6 pt-6 mask-[linear-gradient(to_bottom,#000_50%,transparent)]"
		>
			<div className="relative h-36 w-80">
				{samplePosts.map(({ icon: Icon, title, meta, className }) => (
					<div
						key={title}
						className={cn(
							"absolute flex h-40 w-28 flex-col rounded-xl border border-foreground/10 bg-[color-mix(in_oklab,var(--feed),var(--foreground)_2.5%)] p-3 shadow-[0_10px_24px_-14px_rgb(0_0_0/0.35)] motion-safe:transition-transform motion-safe:duration-300 motion-safe:ease-out",
							className,
						)}
					>
						<Icon weight="fill" className="size-4 text-foreground/45" />
						<p className="mt-3 text-[13px] leading-snug font-medium text-foreground/80">
							{title}
						</p>
						<p className="mt-1 text-[10px] text-muted-foreground">{meta}</p>
						<span className="mt-4 h-1.5 w-[85%] rounded-full bg-foreground/[0.07]" />
						<span className="mt-1.5 h-1.5 w-[60%] rounded-full bg-foreground/[0.07]" />
						<span className="mt-1.5 h-1.5 w-[75%] rounded-full bg-foreground/[0.07]" />
					</div>
				))}
			</div>
		</div>
	);
}

export const ChannelsArt = () => <Illustration figure={pigeonholes} />;
export const FilesArt = () => <Illustration figure={drawers} />;
export const ActivityArt = () => <Illustration figure={mailbox} />;
export const GraphArt = () => <Illustration figure={pegboard} />;
