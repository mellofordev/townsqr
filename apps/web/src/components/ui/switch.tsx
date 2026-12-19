import { Switch as SwitchPrimitive } from "@base-ui/react/switch";
import { cn } from "#/lib/utils.ts";

export function Switch({ className, ...props }: SwitchPrimitive.Root.Props) {
	return (
		<SwitchPrimitive.Root
			data-slot="switch"
			className={cn(
				"ui-control flex h-5 w-9 items-center rounded-full bg-foreground/20 p-0.5 outline-none focus-visible:ring-2 focus-visible:ring-ring/50 data-checked:bg-foreground disabled:opacity-50",
				className,
			)}
			{...props}
		>
			<SwitchPrimitive.Thumb
				data-slot="switch-thumb"
				className="ui-switch-thumb size-4 rounded-full bg-background shadow-sm data-checked:translate-x-4"
			/>
		</SwitchPrimitive.Root>
	);
}
