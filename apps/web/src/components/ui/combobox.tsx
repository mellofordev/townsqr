import { Combobox as ComboboxPrimitive } from "@base-ui/react/combobox";
import { CheckIcon, MagnifyingGlassIcon } from "#/components/icons.tsx";
import { Input } from "#/components/ui/input.tsx";
import { cn } from "#/lib/utils.ts";

export const Combobox = ComboboxPrimitive.Root;
export const ComboboxTrigger = ComboboxPrimitive.Trigger;
export const ComboboxList = ComboboxPrimitive.List;
export const ComboboxEmpty = ComboboxPrimitive.Empty;
export const ComboboxGroup = ComboboxPrimitive.Group;
export const ComboboxGroupLabel = ComboboxPrimitive.GroupLabel;
export const ComboboxRow = ComboboxPrimitive.Row;

export function ComboboxContent({
	className,
	...props
}: ComboboxPrimitive.Popup.Props) {
	return (
		<ComboboxPrimitive.Portal>
			<ComboboxPrimitive.Positioner
				align="start"
				sideOffset={6}
				collisionPadding={12}
				className="isolate z-50"
			>
				<ComboboxPrimitive.Popup
					data-slot="combobox-content"
					className={cn(
						"ui-popup flex max-h-(--available-height) w-88 max-w-[calc(100vw-1.5rem)] origin-(--transform-origin) flex-col overflow-hidden rounded-2xl bg-popover p-1.5 text-sm text-popover-foreground shadow-(--float) outline-none",
						className,
					)}
					{...props}
				/>
			</ComboboxPrimitive.Positioner>
		</ComboboxPrimitive.Portal>
	);
}

export function ComboboxInput(props: ComboboxPrimitive.Input.Props) {
	return (
		<div className="relative m-1 mb-1.5 shrink-0">
			<MagnifyingGlassIcon className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
			<ComboboxPrimitive.Input
				render={<Input className="h-8 pl-9" />}
				{...props}
			/>
		</div>
	);
}

export function ComboboxItem({
	className,
	children,
	...props
}: ComboboxPrimitive.Item.Props) {
	return (
		<ComboboxPrimitive.Item
			data-slot="combobox-item"
			className={cn(
				"ui-row flex min-h-8 cursor-pointer items-center gap-2.5 rounded-xl px-2.5 outline-none select-none data-highlighted:bg-accent data-disabled:cursor-default",
				className,
			)}
			{...props}
		>
			{children}
			<ComboboxPrimitive.ItemIndicator>
				<CheckIcon className="size-4" weight="bold" />
			</ComboboxPrimitive.ItemIndicator>
		</ComboboxPrimitive.Item>
	);
}

export function ComboboxCell({
	className,
	...props
}: ComboboxPrimitive.Item.Props) {
	return (
		<ComboboxPrimitive.Item
			data-slot="combobox-cell"
			className={cn(
				"flex size-8 items-center justify-center rounded-lg outline-none select-none data-highlighted:bg-accent data-selected:bg-foreground/[0.08]",
				className,
			)}
			{...props}
		/>
	);
}
