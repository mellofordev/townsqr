import { useQuery } from "@tanstack/react-query";
import {
	type ChannelIcon,
	type ChannelIconColor,
	channelIconColors,
} from "@townsqr/contract/channel-icon";
import { useState } from "react";
import { iconColors } from "#/components/channel-icon.tsx";
import { useCustomEmoji } from "#/components/emoji.tsx";
import { Button } from "#/components/ui/button.tsx";
import { RadioGroupItem } from "#/components/ui/radio-group.tsx";
import {
	Tabs,
	TabsContent,
	TabsList,
	TabsTrigger,
} from "#/components/ui/tabs.tsx";
import { cn } from "#/lib/utils.ts";
import { useWorkspace } from "#/store/workspace.ts";
import { CustomEmojiTab } from "./custom-emoji-tab.tsx";
import {
	customItem,
	type EmojiPick,
	emojiGroups,
	iconGroups,
	readRecent,
	rememberRecent,
} from "./emoji-items.ts";
import { PickerGrid } from "./picker-grid.tsx";

const panel = "flex min-h-0 flex-1 flex-col";

type ImagePick = Exclude<EmojiPick, { kind: "icon" }>;

function selectedValue(value: ChannelIcon | null) {
	if (!value) return null;
	if (value.kind === "icon") return value.name;
	return value.kind === "custom" ? `custom:${value.id}` : value.id;
}

function EmojiTab({
	selected,
	onPick,
}: {
	selected: string | null;
	onPick: (item: { value: string; pick: ImagePick }) => void;
}) {
	const workspace = useWorkspace();
	const custom = useCustomEmoji();
	const standard = useQuery(emojiGroups);
	const [recent] = useState(readRecent);
	const all = standard.data
		? [
				{
					value: "Custom",
					items: custom.items.map((item) => customItem(item, workspace.id)),
				},
				...standard.data,
			]
		: [];
	const byValue = new Map(
		all.flatMap((group) => group.items).map((item) => [item.value, item]),
	);
	return (
		<PickerGrid
			label="Search emoji"
			groups={[
				{
					value: "Recent",
					items: recent.flatMap((value) => byValue.get(value) ?? []),
				},
				...all,
			]}
			selected={selected}
			empty={standard.isError ? "Could not load emoji." : "Loading emoji…"}
			onPick={onPick}
		/>
	);
}

export type EmojiPickerProps = {
	value?: ChannelIcon | null;
	icons?: boolean;
	onPick: (pick: EmojiPick, keepOpen?: boolean) => void;
	onRemove?: () => void;
};

export default function PickerTabs({
	value = null,
	icons = false,
	onPick,
	onRemove,
}: EmojiPickerProps) {
	const custom = useCustomEmoji();
	const [color, setColor] = useState<ChannelIconColor>(
		value?.kind === "icon" ? value.color : "gray",
	);
	const selected = selectedValue(value);
	const pickImage = (item: { value: string; pick: ImagePick }) => {
		rememberRecent(item.value);
		onPick(item.pick);
	};
	return (
		<Tabs
			defaultValue={value?.kind === "icon" ? "icons" : (value?.kind ?? "emoji")}
			className="flex h-full flex-col"
		>
			<div className="flex items-center border-b pb-2">
				<TabsList aria-label="Emoji type">
					<TabsTrigger value="emoji">Emoji</TabsTrigger>
					<TabsTrigger value="custom">Custom</TabsTrigger>
					{icons && <TabsTrigger value="icons">Icons</TabsTrigger>}
				</TabsList>
				{value && onRemove && (
					<Button
						type="button"
						size="sm"
						variant="ghost"
						className="ml-auto text-muted-foreground"
						onClick={onRemove}
					>
						Remove
					</Button>
				)}
			</div>
			<TabsContent value="emoji" className={panel}>
				<EmojiTab selected={selected} onPick={pickImage} />
			</TabsContent>
			<TabsContent value="custom" className={panel}>
				<CustomEmojiTab
					emoji={custom.items}
					selected={selected}
					onPick={pickImage}
				/>
			</TabsContent>
			{icons && (
				<TabsContent value="icons" className={panel}>
					<PickerGrid
						label="Search icons"
						groups={iconGroups}
						selected={selected}
						color={color}
						onPick={({ icon }) => onPick({ kind: "icon", name: icon, color })}
					>
						<fieldset className="flex items-center gap-2 px-2 py-1.5">
							<legend className="sr-only">Icon colour</legend>
							{channelIconColors.map((item) => (
								<RadioGroupItem
									key={item}
									name="icon-colour"
									aria-label={iconColors[item].label}
									checked={item === color}
									className={cn(
										"size-5 appearance-none rounded-full outline-none ring-offset-2 ring-offset-popover checked:ring-2 checked:ring-foreground/40 focus-visible:ring-2 focus-visible:ring-ring/60",
										iconColors[item].swatch,
									)}
									onChange={() => {
										setColor(item);
										if (value?.kind === "icon")
											onPick({ ...value, color: item }, true);
									}}
								/>
							))}
						</fieldset>
					</PickerGrid>
				</TabsContent>
			)}
		</Tabs>
	);
}
