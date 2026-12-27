import { type ReactNode, useState } from "react";
import { Button } from "#/components/ui/button.tsx";
import {
	Popover,
	PopoverContent,
	PopoverTrigger,
} from "#/components/ui/popover.tsx";
import {
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from "#/components/ui/tooltip.tsx";

export function Tool({
	label,
	children,
	action,
	pressed,
	size = "icon",
}: {
	label: string;
	children: ReactNode;
	action: () => void;
	pressed?: boolean;
	size?: "icon" | "icon-sm";
}) {
	return (
		<Tooltip>
			<TooltipTrigger
				render={
					<Button
						type="button"
						variant="ghost"
						size={size}
						aria-label={label}
						aria-pressed={pressed}
						className="aria-pressed:bg-foreground/10 aria-pressed:text-foreground"
						onClick={action}
					/>
				}
			>
				{children}
			</TooltipTrigger>
			<TooltipContent>{label}</TooltipContent>
		</Tooltip>
	);
}

export function Picker({
	label,
	icon,
	children,
}: {
	label: string;
	icon: ReactNode;
	children: (close: () => void) => ReactNode;
}) {
	const [open, setOpen] = useState(false);
	return (
		<Popover open={open} onOpenChange={setOpen}>
			<Tooltip>
				<TooltipTrigger
					render={
						<PopoverTrigger
							render={
								<Button
									type="button"
									variant="ghost"
									size="icon"
									aria-label={label}
								/>
							}
						/>
					}
				>
					{icon}
				</TooltipTrigger>
				<TooltipContent>{label}</TooltipContent>
			</Tooltip>
			<PopoverContent
				side="top"
				align="start"
				finalFocus={false}
				aria-label={label}
				className="ui-popup"
			>
				{children(() => setOpen(false))}
			</PopoverContent>
		</Popover>
	);
}
