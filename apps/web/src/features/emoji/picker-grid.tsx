import type { ChannelIconColor } from "@townsqr/contract/channel-icon";
import { type ReactNode, useState } from "react";
import { iconColors, iconGlyphs } from "#/components/channel-icon.tsx";
import { SparkleIcon } from "#/components/icons.tsx";
import { Button } from "#/components/ui/button.tsx";
import {
	Combobox,
	ComboboxCell,
	ComboboxEmpty,
	ComboboxGroup,
	ComboboxGroupLabel,
	ComboboxInput,
	ComboboxList,
	ComboboxRow,
} from "#/components/ui/combobox.tsx";
import { cn } from "#/lib/utils.ts";
import type { PickerGroup, PickerItem } from "./emoji-items.ts";

const columns = 10;
const pageSize = 150;

function rows<Item>(items: Item[]) {
	return Array.from({ length: Math.ceil(items.length / columns) }, (_, row) =>
		items.slice(row * columns, (row + 1) * columns),
	);
}

function matching<Item extends PickerItem>(
	groups: PickerGroup<Item>[],
	query: string,
): PickerGroup<Item>[] {
	const text = query.trim().toLowerCase().replace(/^:|:$/g, "");
	if (!text) return groups;
	const found = new Map(
		groups
			.flatMap((group) => group.items)
			.filter(
				(item) => item.label.includes(text) || item.keywords.includes(text),
			)
			.map((item) => [item.value, item]),
	);
	return found.size ? [{ value: "Results", items: [...found.values()] }] : [];
}

function firstItems<Item extends PickerItem>(
	groups: PickerGroup<Item>[],
	limit: number,
): PickerGroup<Item>[] {
	let left = limit;
	return groups.flatMap(({ value, items }) => {
		const shown = items.slice(0, left);
		left -= shown.length;
		return shown.length ? [{ value, items: shown }] : [];
	});
}

function Glyph({ item, color }: { item: PickerItem; color: ChannelIconColor }) {
	if ("icon" in item) {
		const Icon = iconGlyphs[item.icon];
		return (
			<Icon
				aria-hidden="true"
				className={cn("size-5", iconColors[color].text)}
			/>
		);
	}
	return (
		<img
			src={item.src}
			alt=""
			loading="lazy"
			decoding="async"
			draggable={false}
			className="size-6 object-contain"
		/>
	);
}

export function PickerGrid<Item extends PickerItem>({
	label,
	groups,
	selected = null,
	color = "gray",
	empty,
	onPick,
	children,
}: {
	label: string;
	groups: PickerGroup<Item>[];
	selected?: string | null;
	color?: ChannelIconColor;
	empty?: ReactNode;
	onPick: (item: Item) => void;
	children?: ReactNode;
}) {
	const [query, setQuery] = useState("");
	const [limit, setLimit] = useState(pageSize);
	const items = groups.flatMap((group) => group.items);
	return (
		<Combobox
			inline
			open
			grid
			autoHighlight
			filter={null}
			items={firstItems(matching(groups, query), limit)}
			value={items.find((item) => item.value === selected) ?? null}
			isItemEqualToValue={(a: Item, b: Item) => a.value === b.value}
			inputValue={query}
			onInputValueChange={(value, { reason }) => {
				if (reason !== "input-change") return;
				setQuery(value);
				setLimit(pageSize);
			}}
		>
			<div className="grid grid-cols-[1fr_auto] items-center">
				<ComboboxInput autoFocus placeholder={label} aria-label={label} />
				<Button
					type="button"
					size="icon-sm"
					variant="ghost"
					aria-label="Pick one at random"
					title="Random"
					className="text-muted-foreground"
					disabled={!items.length}
					onClick={() => {
						const item = items[Math.floor(Math.random() * items.length)];
						if (item) onPick(item);
					}}
				>
					<SparkleIcon />
				</Button>
			</div>
			{children}
			<div
				className="min-h-0 flex-1 scroll-pt-7 overflow-y-auto overscroll-contain px-1"
				onScroll={({ currentTarget: list }) => {
					const below = list.scrollHeight - list.scrollTop - list.clientHeight;
					if (below < list.clientHeight && limit < items.length)
						setLimit(limit + pageSize);
				}}
			>
				<ComboboxEmpty className="px-2 py-6 text-center text-sm text-muted-foreground empty:hidden">
					{items.length ? `Nothing matches “${query.trim()}”.` : empty}
				</ComboboxEmpty>
				<ComboboxList aria-label={label}>
					{(group: PickerGroup<Item>) => (
						<ComboboxGroup key={group.value} items={group.items}>
							<ComboboxGroupLabel className="sticky top-0 z-10 bg-popover px-1 pt-2 pb-1 text-xs font-medium text-muted-foreground">
								{group.value}
							</ComboboxGroupLabel>
							{rows(group.items).map((row) => (
								<ComboboxRow
									key={row[0]?.value}
									className="grid grid-cols-10 gap-0.5"
								>
									{row.map((item) => (
										<ComboboxCell
											key={item.value}
											value={item}
											aria-label={item.label}
											title={item.label}
											onClick={() => onPick(item)}
										>
											<Glyph item={item} color={color} />
										</ComboboxCell>
									))}
								</ComboboxRow>
							))}
						</ComboboxGroup>
					)}
				</ComboboxList>
			</div>
		</Combobox>
	);
}
