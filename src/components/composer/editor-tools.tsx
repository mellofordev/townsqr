import { Popover } from "@base-ui/react/popover";
import { type ReactNode, useState } from "react";
import { Button } from "#/components/ui/button.tsx";
import { Input } from "#/components/ui/input.tsx";
import {
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from "#/components/ui/tooltip.tsx";
import { type Concept, kinds } from "#/types/ontology.ts";

export function Tool({
	label,
	children,
	action,
	pressed,
}: {
	label: string;
	children: ReactNode;
	action: () => void;
	pressed?: boolean;
}) {
	return (
		<Tooltip>
			<TooltipTrigger
				render={
					<Button
						type="button"
						variant="ghost"
						size="icon"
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
		<Popover.Root open={open} onOpenChange={setOpen}>
			<Tooltip>
				<TooltipTrigger
					render={
						<Popover.Trigger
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
			<Popover.Portal>
				<Popover.Positioner
					side="top"
					align="start"
					sideOffset={6}
					className="z-[60]"
				>
					<Popover.Popup
						finalFocus={false}
						aria-label={label}
						className="ui-popup max-w-[90vw] origin-(--transform-origin) rounded-xl bg-popover p-2 text-foreground shadow-(--float)"
					>
						{children(() => setOpen(false))}
					</Popover.Popup>
				</Popover.Positioner>
			</Popover.Portal>
		</Popover.Root>
	);
}

export function TagForm({ insert }: { insert: (value: string) => void }) {
	const [kind, setKind] = useState<Concept["kind"]>("topic");
	const [label, setLabel] = useState("");
	return (
		<form
			className="grid w-64 max-w-full gap-2"
			onSubmit={(event) => {
				event.preventDefault();
				event.stopPropagation();
				if (label.trim()) insert(`[[${kind}:${label.trim()}]] `);
			}}
		>
			<div className="flex justify-between">
				{(["topic", ...kinds.filter((k) => k !== "topic")] as const).map(
					(item) => (
						<Button
							type="button"
							key={item}
							size="xs"
							variant={item === kind ? "secondary" : "ghost"}
							aria-pressed={item === kind}
							className="capitalize"
							onClick={() => setKind(item)}
						>
							{item}
						</Button>
					),
				)}
			</div>
			<Input
				aria-label="Tag name"
				placeholder={`Name this ${kind}…`}
				maxLength={80}
				value={label}
				onChange={(e) => setLabel(e.target.value.replace(/[[\]]/g, ""))}
			/>
			<Button type="submit" disabled={!label.trim()}>
				Insert tag
			</Button>
		</form>
	);
}
