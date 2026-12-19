import "./onboarding.css";
import type { CSSProperties, ReactNode } from "react";
import { Logo } from "#/components/brand/logo.tsx";
import { cn } from "#/lib/utils.ts";

export function stagger(index: number) {
	return { "--i": index } as CSSProperties;
}

export function CenteredStep({
	title,
	description,
	logo = false,
	footer,
	children,
}: {
	title: ReactNode;
	description?: ReactNode;
	logo?: boolean;
	footer?: ReactNode;
	children: ReactNode;
}) {
	return (
		<main className="relative flex min-h-svh flex-col items-center px-5">
			<section className="flex w-full max-w-[22rem] flex-1 flex-col items-center justify-center py-16 text-center">
				{logo && <Logo draw className="mb-7 size-12" />}
				<h1
					className="ob-enter text-[1.375rem] leading-tight font-medium tracking-[-0.02em]"
					style={stagger(1)}
				>
					{title}
				</h1>
				{description && (
					<p
						className="ob-enter mt-2 text-md text-muted-foreground"
						style={stagger(2)}
					>
						{description}
					</p>
				)}
				<div className="mt-8 w-full text-left">{children}</div>
			</section>
			{footer && (
				<footer
					className="ob-enter grid justify-items-center gap-1 pb-8 text-sm text-muted-foreground"
					style={stagger(6)}
				>
					{footer}
				</footer>
			)}
		</main>
	);
}

export function Field({
	label,
	htmlFor,
	aside,
	index,
	className,
	children,
}: {
	label: ReactNode;
	htmlFor?: string;
	aside?: ReactNode;
	index: number;
	className?: string;
	children: ReactNode;
}) {
	return (
		<div
			className={cn("ob-enter grid gap-2", className)}
			style={stagger(index)}
		>
			<div className="flex min-h-5 items-center justify-between gap-3">
				<label
					htmlFor={htmlFor}
					className="text-sm font-medium text-muted-foreground"
				>
					{label}
				</label>
				{aside}
			</div>
			{children}
		</div>
	);
}

export const fieldClass = "h-10 rounded-xl px-3.5 pointer-coarse:h-11";
