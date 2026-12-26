import type { ReactNode, SVGProps } from "react";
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
			<div className="mb-5 text-foreground/75">{illustration}</div>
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

function Art({ children, ...props }: SVGProps<SVGSVGElement>) {
	return (
		<svg
			viewBox="0 0 96 96"
			fill="none"
			stroke="currentColor"
			strokeWidth={1.25}
			strokeLinecap="round"
			strokeLinejoin="round"
			aria-hidden="true"
			className="size-24"
			{...props}
		>
			{children}
		</svg>
	);
}

const face = "var(--feed)";

export function PostsArt() {
	return (
		<Art>
			<rect
				x="16"
				y="22"
				width="54"
				height="62"
				rx="6"
				fill={face}
				strokeOpacity=".4"
			/>
			<rect
				x="21"
				y="17"
				width="54"
				height="62"
				rx="6"
				fill={face}
				strokeOpacity=".65"
			/>
			<rect x="26" y="12" width="54" height="62" rx="6" fill={face} />
			<circle cx="38" cy="25" r="5" />
			<path d="M47 23h20M47 28h12M34 41h38M34 48h36M34 55h22" />
			<path d="M34 65h6M45 65h6" opacity=".6" />
		</Art>
	);
}

export function ChannelsArt() {
	return (
		<Art>
			<rect
				x="14"
				y="26"
				width="52"
				height="52"
				rx="12"
				fill={face}
				strokeOpacity=".4"
			/>
			<rect
				x="21"
				y="20"
				width="52"
				height="52"
				rx="12"
				fill={face}
				strokeOpacity=".65"
			/>
			<rect x="28" y="14" width="52" height="52" rx="12" fill={face} />
			<path d="M48 28l-4 24M60 28l-4 24M41 35h24M39 45h24" strokeWidth={1.5} />
		</Art>
	);
}

export function FilesArt() {
	const folder =
		"M18 36a4 4 0 0 1 4-4h14l5 5h33a4 4 0 0 1 4 4v33a4 4 0 0 1-4 4H22a4 4 0 0 1-4-4z";
	return (
		<Art>
			<path
				d={folder}
				transform="translate(6 -12)"
				fill={face}
				strokeOpacity=".4"
			/>
			<path
				d={folder}
				transform="translate(3 -6)"
				fill={face}
				strokeOpacity=".65"
			/>
			<rect x="30" y="24" width="34" height="30" rx="3" fill={face} />
			<path d="M36 32h16M36 38h22M36 44h12" opacity=".7" />
			<path d={folder} fill={face} />
			<path d="M18 46h60" opacity=".5" />
		</Art>
	);
}

export function ActivityArt() {
	return (
		<Art>
			<rect
				x="26"
				y="24"
				width="44"
				height="22"
				rx="7"
				fill={face}
				strokeOpacity=".4"
			/>
			<rect
				x="20"
				y="32"
				width="56"
				height="24"
				rx="8"
				fill={face}
				strokeOpacity=".65"
			/>
			<rect x="14" y="41" width="68" height="28" rx="9" fill={face} />
			<circle cx="28" cy="55" r="6" />
			<path d="M40 51h26M40 58h16" />
			<circle
				cx="79"
				cy="42"
				r="4"
				fill="currentColor"
				stroke={face}
				strokeWidth={2.5}
			/>
		</Art>
	);
}

export function GraphArt() {
	const nodes: [number, number, number][] = [
		[22, 30, 6],
		[72, 22, 7],
		[78, 62, 6],
		[24, 70, 7],
		[50, 82, 4.5],
		[48, 14, 4.5],
	];
	return (
		<Art>
			<path
				d="M48 48L22 30M48 48L72 22M48 48L78 62M48 48L24 70M48 48L50 82M48 48L48 14M22 30L48 14M72 22L78 62M24 70L50 82"
				opacity=".55"
			/>
			{nodes.map(([cx, cy, r]) => (
				<circle key={`${cx}-${cy}`} cx={cx} cy={cy} r={r} fill={face} />
			))}
			<circle cx="48" cy="48" r="11" fill={face} />
			<circle cx="48" cy="48" r="4" fill="currentColor" stroke="none" />
		</Art>
	);
}
