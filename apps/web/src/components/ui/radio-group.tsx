import type { ComponentProps } from "react";
import { cn } from "#/lib/utils.ts";

export function RadioGroupItem({
	className,
	...props
}: Omit<ComponentProps<"input">, "type">) {
	return (
		<input
			type="radio"
			data-slot="radio-group-item"
			className={cn("size-4 shrink-0 accent-foreground", className)}
			{...props}
		/>
	);
}
