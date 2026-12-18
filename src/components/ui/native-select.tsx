import type { ComponentProps } from "react";
import { cn } from "#/lib/utils.ts";

export function NativeSelect({
	className,
	...props
}: ComponentProps<"select">) {
	return (
		<select
			data-slot="native-select"
			className={cn(
				"h-8 min-w-0 rounded-md bg-(--field) px-1.5 text-xs font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring/50 disabled:opacity-50",
				className,
			)}
			{...props}
		/>
	);
}
