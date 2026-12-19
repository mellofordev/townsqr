import { type Concept, kinds } from "@townsqr/contract/ontology";
import { type ReactNode, useState } from "react";
import { Button } from "#/components/ui/button.tsx";
import { Input } from "#/components/ui/input.tsx";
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
