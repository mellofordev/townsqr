import { cn } from "#/lib/utils.ts";

export function Avatar({
	name,
	small = false,
	className,
}: {
	name: string;
	small?: boolean;
	className?: string;
}) {
	const initials = name
		.trim()
		.split(/\s+/)
		.slice(0, 2)
		.map((part) => part[0])
		.join("")
		.toUpperCase();
	return (
		<span
			aria-hidden="true"
			className={cn(
				"grid shrink-0 place-items-center rounded-full bg-foreground/[0.07] font-semibold text-foreground/70 dark:bg-foreground/10",
				small ? "size-6 text-[10px]" : "size-8 text-[11px]",
				className,
			)}
		>
			{initials}
		</span>
	);
}
