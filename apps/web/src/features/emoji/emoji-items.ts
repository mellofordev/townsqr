import { queryOptions } from "@tanstack/react-query";
import {
	type ChannelIconColor,
	type ChannelIconName,
	channelIconNames,
} from "@townsqr/contract/channel-icon";
import type { CustomEmoji } from "@townsqr/contract/emoji";
import { reactions } from "@townsqr/contract/posts";
import {
	customEmojiSource,
	emojiId,
	emojiSource,
} from "#/components/emoji.tsx";

export type EmojiPick =
	| { kind: "emoji"; id: string }
	| { kind: "custom"; id: string; name: string }
	| { kind: "icon"; name: ChannelIconName; color: ChannelIconColor };

type ImageItem = {
	value: string;
	label: string;
	keywords: string;
	src: string;
	pick: Exclude<EmojiPick, { kind: "icon" }>;
};
type IconItem = {
	value: string;
	label: string;
	keywords: string;
	icon: ChannelIconName;
};
export type PickerItem = ImageItem | IconItem;
export type PickerGroup<Item extends PickerItem = PickerItem> = {
	value: string;
	items: Item[];
};

type EmojiIndex = {
	categories: string[];
	emoji: [id: string, label: string, keywords: string, category: number][];
};

export const emojiGroups = queryOptions({
	queryKey: ["emoji-index"],
	queryFn: async ({ signal }): Promise<PickerGroup<ImageItem>[]> => {
		const response = await fetch("/emoji/data.json", { signal });
		if (!response.ok) throw new Error("Could not load emoji");
		const { categories, emoji } = (await response.json()) as EmojiIndex;
		return categories.map((value, index) => ({
			value,
			items: emoji
				.filter(([, , , category]) => category === index)
				.map(([id, label, keywords]) => ({
					value: id,
					label,
					keywords,
					src: emojiSource(id),
					pick: { kind: "emoji", id },
				})),
		}));
	},
	staleTime: Number.POSITIVE_INFINITY,
	gcTime: Number.POSITIVE_INFINITY,
});

export function customItem(
	{ id, name }: Pick<CustomEmoji, "id" | "name">,
	workspaceId: string,
): ImageItem {
	return {
		value: `custom:${id}`,
		label: `:${name}:`,
		keywords: name,
		src: customEmojiSource(workspaceId, id),
		pick: { kind: "custom", id, name },
	};
}

export const iconGroups: PickerGroup<IconItem>[] = [
	{
		value: "Icons",
		items: channelIconNames.map((icon) => ({
			value: icon,
			label: icon.replaceAll("-", " "),
			keywords: "",
			icon,
		})),
	},
];

const recentKey = "townsqr:recent-emoji";
const recentLimit = 24;

export function readRecent(): string[] {
	try {
		const value: unknown = JSON.parse(localStorage.getItem(recentKey) ?? "[]");
		if (Array.isArray(value) && value.length)
			return value.filter((id): id is string => typeof id === "string");
	} catch {}
	return reactions.map((value) => emojiId(value));
}

export function rememberRecent(value: string) {
	const stored = localStorage.getItem(recentKey) ? readRecent() : [];
	localStorage.setItem(
		recentKey,
		JSON.stringify(
			[value, ...stored.filter((item) => item !== value)].slice(0, recentLimit),
		),
	);
}
