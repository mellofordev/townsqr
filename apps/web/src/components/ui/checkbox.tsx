import type { ComponentProps } from "react";
import { cn } from "#/lib/utils.ts";

export function Checkbox({
	className,
	...props
}: Omit<ComponentProps<"input">, "type">) {
	return (
		<input
			type="checkbox"
			data-slot="checkbox"
			className={cn("size-4 shrink-0 accent-foreground", className)}
			{...props}
		/>
	);
}
