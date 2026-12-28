import { Popover as PopoverPrimitive } from "@base-ui/react/popover";
import { cn } from "#/lib/utils.ts";

export const createPopoverHandle = PopoverPrimitive.createHandle;
export const Popover = PopoverPrimitive.Root;
export const PopoverTrigger = PopoverPrimitive.Trigger;

export function PopoverContent({
	anchor,
	align = "center",
	side = "bottom",
	sideOffset = 6,
	className,
	...props
}: PopoverPrimitive.Popup.Props &
	Pick<
		PopoverPrimitive.Positioner.Props,
		"anchor" | "align" | "side" | "sideOffset"
	>) {
	return (
		<PopoverPrimitive.Portal>
			<PopoverPrimitive.Positioner
				anchor={anchor}
				align={align}
				side={side}
				sideOffset={sideOffset}
				className="isolate z-[60] data-anchor-hidden:has-data-format-bar:invisible"
			>
				<PopoverPrimitive.Popup
					data-slot="popover-content"
					className={cn(
						"max-w-[90vw] origin-(--transform-origin) rounded-xl bg-popover p-2 text-popover-foreground shadow-(--float) outline-none",
						className,
					)}
					{...props}
				/>
			</PopoverPrimitive.Positioner>
		</PopoverPrimitive.Portal>
	);
}
