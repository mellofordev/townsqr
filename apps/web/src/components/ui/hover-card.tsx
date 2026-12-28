import { PreviewCard as PreviewCardPrimitive } from "@base-ui/react/preview-card";
import { cn } from "#/lib/utils.ts";

export const HoverCard = PreviewCardPrimitive.Root;

export function HoverCardTrigger({
	delay = 300,
	closeDelay = 100,
	...props
}: PreviewCardPrimitive.Trigger.Props) {
	return (
		<PreviewCardPrimitive.Trigger
			data-slot="hover-card-trigger"
			delay={delay}
			closeDelay={closeDelay}
			{...props}
		/>
	);
}

export function HoverCardContent({
	align = "center",
	side = "top",
	sideOffset = 6,
	className,
	...props
}: PreviewCardPrimitive.Popup.Props &
	Pick<
		PreviewCardPrimitive.Positioner.Props,
		"align" | "side" | "sideOffset"
	>) {
	return (
		<PreviewCardPrimitive.Portal>
			<PreviewCardPrimitive.Positioner
				align={align}
				side={side}
				sideOffset={sideOffset}
				className="isolate z-50"
			>
				<PreviewCardPrimitive.Popup
					data-slot="hover-card-content"
					className={cn(
						"ui-popup max-w-[90vw] origin-(--transform-origin) rounded-xl bg-popover/90 p-2 text-sm text-popover-foreground shadow-(--float) backdrop-blur-xl backdrop-saturate-150 outline-none",
						className,
					)}
					{...props}
				/>
			</PreviewCardPrimitive.Positioner>
		</PreviewCardPrimitive.Portal>
	);
}
