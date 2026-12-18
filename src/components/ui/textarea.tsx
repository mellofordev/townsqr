import type { ComponentProps } from "react";
import { cn } from "#/lib/utils.ts";

export function Textarea({ className, ...props }: ComponentProps<"textarea">) {
	return (
		<textarea
			data-slot="textarea"
			className={cn(
				"min-w-0 resize-none bg-transparent text-base outline-none placeholder:text-muted-foreground disabled:opacity-50",
				className,
			)}
			{...props}
		/>
	);
}
