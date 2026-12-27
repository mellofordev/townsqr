import {
	queryOptions,
	useMutation,
	useQuery,
	useQueryClient,
} from "@tanstack/react-query";
import { customEmojiOptions } from "@townsqr/client/emoji";
import {
	type ChannelIcon,
	type ChannelIconColor,
	type ChannelIconName,
	channelIconColors,
	channelIconNames,
} from "@townsqr/contract/channel-icon";
import { type CustomEmoji, customEmojiName } from "@townsqr/contract/emoji";
import { reactions } from "@townsqr/contract/posts";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { iconColors, iconGlyph } from "#/components/channel-icon.tsx";
import {
	type CustomEmojiSet,
	customEmojiSource,
	emojiId,
	emojiSource,
	useCustomEmoji,
} from "#/components/emoji.tsx";
import {
	MagnifyingGlassIcon,
	PlusIcon,
	SparkleIcon,
	XIcon,
} from "#/components/icons.tsx";
import { Button } from "#/components/ui/button.tsx";
import { Input } from "#/components/ui/input.tsx";
import { api } from "#/lib/api.ts";
import { thumbnail } from "#/lib/thumbnail.ts";
import { cn } from "#/lib/utils.ts";
import { useWorkspace } from "#/store/workspace.ts";

export type EmojiPick =
	| { kind: "emoji"; id: string }
	| { kind: "custom"; id: string; name: string }
	| { kind: "icon"; name: ChannelIconName; color: ChannelIconColor };

type EmojiIndex = {
	categories: string[];
	emoji: [id: string, label: string, keywords: string, category: number][];
};

const emojiIndex = queryOptions({
	queryKey: ["emoji-index"],
	queryFn: async ({ signal }) => {
		const response = await fetch("/emoji/data.json", { signal });
		if (!response.ok) throw new Error("Could not load emoji");
		return (await response.json()) as EmojiIndex;
	},
	staleTime: Number.POSITIVE_INFINITY,
	gcTime: Number.POSITIVE_INFINITY,
});

const recentKey = "townsqr:recent-emoji";
const customPrefix = "custom:";

function readRecent(): string[] {
	try {
		const value: unknown = JSON.parse(localStorage.getItem(recentKey) ?? "[]");
		return Array.isArray(value)
			? value.filter((id): id is string => typeof id === "string")
			: [];
	} catch {
		return [];
	}
}

function remember(key: string) {
	const next = [key, ...readRecent().filter((item) => item !== key)].slice(
		0,
		24,
	);
	localStorage.setItem(recentKey, JSON.stringify(next));
}

const pick = <T,>(items: readonly T[]) =>
	items[Math.floor(Math.random() * items.length)] as T;

const cell =
	"relative flex items-center justify-center rounded-md outline-none hover:bg-foreground/[0.06] focus-visible:ring-2 focus-visible:ring-ring/60 aria-pressed:bg-foreground/[0.08]";

const note = "px-2 py-6 text-center text-sm text-muted-foreground";

type Tile = { key: string; label: string; src: string; pick: EmojiPick };

function TileGrid({
	tiles,
	selected,
	onPick,
}: {
	tiles: Tile[];
	selected: (pick: EmojiPick) => boolean;
	onPick: (tile: Tile) => void;
}) {
	return (
		<div className="grid grid-cols-10 gap-0.5">
			{tiles.map((tile) => (
				<button
					key={tile.key}
					type="button"
					aria-label={tile.label}
					aria-pressed={selected(tile.pick)}
					title={tile.label}
					className={cn(cell, "size-8")}
					onClick={() => onPick(tile)}
				>
					<img
						src={tile.src}
						alt=""
						loading="lazy"
						decoding="async"
						draggable={false}
						className="size-6 object-contain"
					/>
				</button>
			))}
		</div>
	);
}

function customTile(item: CustomEmoji, workspaceId: string): Tile {
	return {
		key: `${customPrefix}${item.id}`,
		label: `:${item.name}:`,
		src: customEmojiSource(workspaceId, item.id),
		pick: { kind: "custom", id: item.id, name: item.name },
	};
}

function EmojiGrid({
	query,
	custom,
	selected,
	onPick,
}: {
	query: string;
	custom: CustomEmojiSet;
	selected: (pick: EmojiPick) => boolean;
	onPick: (tile: Tile) => void;
}) {
	const index = useQuery(emojiIndex);
	if (index.isPending) return <p className={note}>Loading emoji…</p>;
	if (index.isError)
		return (
			<p role="alert" className="px-2 py-6 text-center text-sm">
				Could not load emoji.
			</p>
		);
	const { categories, emoji } = index.data;
	const standard = new Map(
		emoji.map(([id, label]) => [
			id,
			{ key: id, label, src: emojiSource(id), pick: { kind: "emoji", id } },
		]),
	) as Map<string, Tile>;
	const customTiles = custom.workspaceId
		? custom.items.map((item) => customTile(item, custom.workspaceId as string))
		: [];
	const byKey = new Map([
		...standard,
		...customTiles.map((tile) => [tile.key, tile] as const),
	]);
	const search = query.trim().toLowerCase().replace(/^:|:$/g, "");
	const stored = readRecent();
	const recent = (
		stored.length ? stored : reactions.map((value) => emojiId(value))
	).flatMap((key) => byKey.get(key) ?? []);
	const sections: { title: string; tiles: Tile[] }[] = search
		? [
				{
					title: "Results",
					tiles: [
						...customTiles.filter((tile) => tile.label.includes(search)),
						...emoji
							.filter(
								([, label, keywords]) =>
									label.includes(search) || keywords.includes(search),
							)
							.flatMap(([id]) => standard.get(id) ?? []),
					],
				},
			]
		: [
				{ title: "Recent", tiles: recent },
				{ title: "Custom", tiles: customTiles },
				...categories.map((title, category) => ({
					title,
					tiles: emoji
						.filter((item) => item[3] === category)
						.flatMap(([id]) => standard.get(id) ?? []),
				})),
			];
	const visible = sections.filter((section) => section.tiles.length);
	if (!visible.length)
		return <p className={note}>No emoji match “{query.trim()}”.</p>;
	return (
		<>
			{visible.map((section) => (
				<section key={section.title} aria-label={section.title}>
					<h3 className="sticky top-0 z-10 bg-popover px-1 pt-2 pb-1 text-xs font-medium text-muted-foreground">
						{section.title}
					</h3>
					<TileGrid tiles={section.tiles} selected={selected} onPick={onPick} />
				</section>
			))}
		</>
	);
}

function suggestedName(file: File) {
	return file.name
		.replace(/\.[^.]+$/, "")
		.toLowerCase()
		.replace(/[^a-z0-9_-]+/g, "_")
		.replace(/^_+|_+$/g, "")
		.slice(0, 32);
}

function AddCustomEmoji({
	onDone,
	onCancel,
}: {
	onDone: (emoji: CustomEmoji) => void;
	onCancel: () => void;
}) {
	const workspace = useWorkspace();
	const client = useQueryClient();
	const input = useRef<HTMLInputElement>(null);
	const [image, setImage] = useState<{ file: File; url: string } | null>(null);
	const [name, setName] = useState("");
	const [problem, setProblem] = useState<string | null>(null);
	useEffect(
		() => () => {
			if (image) URL.revokeObjectURL(image.url);
		},
		[image],
	);
	const parsed = customEmojiName.safeParse(name);
	const save = useMutation({
		mutationFn: () => {
			if (!image || !parsed.success) throw new Error("Choose an image.");
			return api.emoji.add({
				organizationId: workspace.id,
				name: parsed.data,
				image: image.file,
			});
		},
		onSuccess: (emoji) => {
			client.setQueryData(
				customEmojiOptions(api, workspace).queryKey,
				(items = []) =>
					[...items, emoji].sort((a, b) => a.name.localeCompare(b.name)),
			);
			onDone(emoji);
		},
		onError: (error) => setProblem(error.message),
	});
	async function choose(file: File | undefined) {
		if (!file) return;
		setProblem(null);
		try {
			const blob = await thumbnail(file, "emoji");
			const resized = new File([blob], "emoji.png", { type: "image/png" });
			setImage({ file: resized, url: URL.createObjectURL(resized) });
			if (!name) setName(suggestedName(file));
		} catch (error) {
			setProblem(error instanceof Error ? error.message : String(error));
		}
	}
	return (
		<form
			aria-label="Add custom emoji"
			className="flex flex-col gap-3 px-1 pt-3"
			onSubmit={(event) => {
				event.preventDefault();
				if (image && parsed.success) save.mutate();
			}}
		>
			<div className="flex items-center gap-3">
				<button
					type="button"
					className="flex size-16 shrink-0 items-center justify-center rounded-xl border border-dashed border-foreground/20 text-muted-foreground outline-none hover:bg-foreground/[0.04] focus-visible:ring-2 focus-visible:ring-ring/60"
					aria-label={image ? "Change image" : "Choose image"}
					onClick={() => input.current?.click()}
				>
					{image ? (
						<img src={image.url} alt="" className="size-10 object-contain" />
					) : (
						<PlusIcon className="size-5" />
					)}
				</button>
				<div className="min-w-0 text-sm">
					<p className="font-medium">Upload an image</p>
					<p className="text-xs text-muted-foreground">
						Square images work best. PNG, JPEG, GIF or WebP.
					</p>
				</div>
				<input
					ref={input}
					hidden
					type="file"
					accept="image/png,image/jpeg,image/gif,image/webp"
					aria-label="Emoji image"
					onChange={(event) => {
						void choose(event.currentTarget.files?.[0]);
						event.currentTarget.value = "";
					}}
				/>
			</div>
			<label className="flex flex-col gap-1.5 text-sm">
				<span className="font-medium">Name</span>
				<div className="relative">
					<span className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-muted-foreground">
						:
					</span>
					<Input
						value={name}
						onChange={(event) => {
							setName(event.target.value);
							setProblem(null);
						}}
						placeholder="party_parrot"
						maxLength={32}
						className="h-8 px-5"
					/>
					<span className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-muted-foreground">
						:
					</span>
				</div>
			</label>
			{(problem || (name && !parsed.success)) && (
				<p role="alert" className="text-xs text-destructive">
					{problem ?? parsed.error?.issues[0]?.message}
				</p>
			)}
			<div className="flex justify-end gap-1.5">
				<Button type="button" size="sm" variant="ghost" onClick={onCancel}>
					Cancel
				</Button>
				<Button
					type="submit"
					size="sm"
					disabled={!image || !parsed.success || save.isPending}
				>
					{save.isPending ? "Adding…" : "Add emoji"}
				</Button>
			</div>
		</form>
	);
}

function CustomGrid({
	query,
	custom,
	selected,
	onPick,
	onAdded,
}: {
	query: string;
	custom: CustomEmojiSet;
	selected: (pick: EmojiPick) => boolean;
	onPick: (tile: Tile) => void;
	onAdded: (emoji: CustomEmoji) => void;
}) {
	const workspace = useWorkspace();
	const client = useQueryClient();
	const [adding, setAdding] = useState(false);
	const [managing, setManaging] = useState(false);
	const remove = useMutation({
		mutationFn: (emoji: CustomEmoji) =>
			api.emoji.remove({ organizationId: workspace.id, emojiId: emoji.id }),
		onSuccess: (_, emoji) =>
			client.setQueryData(
				customEmojiOptions(api, workspace).queryKey,
				(items = []) => items.filter((item) => item.id !== emoji.id),
			),
		onError: () => {
			toast.error("Could not remove the emoji. Try again.", {
				id: "custom-emoji",
			});
		},
	});
	if (adding)
		return (
			<AddCustomEmoji
				onCancel={() => setAdding(false)}
				onDone={(emoji) => {
					setAdding(false);
					onAdded(emoji);
				}}
			/>
		);
	const search = query.trim().toLowerCase().replace(/^:|:$/g, "");
	const items = custom.items.filter((item) => item.name.includes(search));
	const removable = custom.items.some((item) => item.canRemove);
	return (
		<>
			<div className="sticky top-0 z-10 flex items-center bg-popover px-1 pt-2 pb-1">
				<h3 className="text-xs font-medium text-muted-foreground">
					{managing ? "Choose emoji to remove" : "Workspace emoji"}
				</h3>
				{removable && (
					<button
						type="button"
						className="ml-auto rounded text-xs text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/60"
						onClick={() => setManaging(!managing)}
					>
						{managing ? "Done" : "Manage"}
					</button>
				)}
			</div>
			<div className="grid grid-cols-10 gap-0.5">
				{!managing && !search && (
					<button
						type="button"
						aria-label="Add custom emoji"
						title="Add custom emoji"
						className={cn(
							cell,
							"size-8 border border-dashed border-foreground/20 text-muted-foreground",
						)}
						onClick={() => setAdding(true)}
					>
						<PlusIcon className="size-4" />
					</button>
				)}
				{custom.workspaceId &&
					items.map((item) => {
						const tile = customTile(item, custom.workspaceId as string);
						if (managing)
							return (
								<button
									key={tile.key}
									type="button"
									aria-label={`Remove ${tile.label}`}
									title={`Remove ${tile.label}`}
									disabled={!item.canRemove || remove.isPending}
									className={cn(cell, "group size-8 disabled:opacity-40")}
									onClick={() => remove.mutate(item)}
								>
									<img
										src={tile.src}
										alt=""
										draggable={false}
										className="size-6 object-contain"
									/>
									{item.canRemove && (
										<span className="absolute -top-0.5 -right-0.5 flex size-3.5 items-center justify-center rounded-full bg-foreground text-background">
											<XIcon className="size-2.5" />
										</span>
									)}
								</button>
							);
						return (
							<button
								key={tile.key}
								type="button"
								aria-label={tile.label}
								aria-pressed={selected(tile.pick)}
								title={tile.label}
								className={cn(cell, "size-8")}
								onClick={() => onPick(tile)}
							>
								<img
									src={tile.src}
									alt=""
									loading="lazy"
									draggable={false}
									className="size-6 object-contain"
								/>
							</button>
						);
					})}
			</div>
			{!custom.items.length && (
				<p className={note}>
					Add your team’s own emoji. Everyone in the workspace can use them.
				</p>
			)}
			{search && custom.items.length > 0 && !items.length && (
				<p className={note}>No custom emoji match “{query.trim()}”.</p>
			)}
		</>
	);
}

function IconGrid({
	query,
	color,
	value,
	onColor,
	onPick,
}: {
	query: string;
	color: ChannelIconColor;
	value: ChannelIcon | null;
	onColor: (color: ChannelIconColor) => void;
	onPick: (name: ChannelIconName) => void;
}) {
	const search = query.trim().toLowerCase();
	const names = channelIconNames.filter((name) =>
		name.replaceAll("-", " ").includes(search),
	);
	return (
		<>
			<fieldset className="flex items-center gap-1.5 px-1 pt-2 pb-3">
				<legend className="sr-only">Icon colour</legend>
				{channelIconColors.map((item) => (
					<button
						key={item}
						type="button"
						aria-pressed={item === color}
						aria-label={iconColors[item].label}
						className={cn(
							"size-5 rounded-full outline-none ring-offset-2 ring-offset-popover focus-visible:ring-2 focus-visible:ring-ring/60 aria-pressed:ring-2 aria-pressed:ring-foreground/40",
							iconColors[item].swatch,
						)}
						onClick={() => onColor(item)}
					/>
				))}
			</fieldset>
			{names.length ? (
				<div className="grid grid-cols-8 gap-1">
					{names.map((name) => {
						const Glyph = iconGlyph(name);
						return (
							<button
								key={name}
								type="button"
								aria-label={name.replaceAll("-", " ")}
								aria-pressed={
									value?.kind === "icon" &&
									value.name === name &&
									value.color === color
								}
								className={cn(cell, "size-9")}
								onClick={() => onPick(name)}
							>
								<Glyph
									aria-hidden="true"
									className={cn("size-5", iconColors[color].text)}
								/>
							</button>
						);
					})}
				</div>
			) : (
				<p className={note}>No icons match “{query.trim()}”.</p>
			)}
		</>
	);
}

type Tab = "emoji" | "custom" | "icons";
const tabLabels: Record<Tab, string> = {
	emoji: "Emoji",
	custom: "Custom",
	icons: "Icons",
};

export function EmojiPicker({
	value = null,
	icons = false,
	onPick,
	onRemove,
}: {
	value?: ChannelIcon | null;
	icons?: boolean;
	onPick: (pick: EmojiPick, keepOpen?: boolean) => void;
	onRemove?: () => void;
}) {
	const custom = useCustomEmoji();
	const [tab, setTab] = useState<Tab>(() => {
		if (value?.kind === "icon" && icons) return "icons";
		return value?.kind === "custom" ? "custom" : "emoji";
	});
	const [query, setQuery] = useState("");
	const [color, setColor] = useState<ChannelIconColor>(
		value?.kind === "icon" ? value.color : "gray",
	);
	const index = useQuery({ ...emojiIndex, enabled: tab === "emoji" });
	const tabs: Tab[] = icons
		? ["emoji", "custom", "icons"]
		: ["emoji", "custom"];
	const selected = (item: EmojiPick) =>
		item.kind !== "icon" && value?.kind === item.kind && value.id === item.id;
	const chooseTile = (tile: Tile) => {
		remember(tile.key);
		onPick(tile.pick);
	};
	const chooseIcon = (name: ChannelIconName) =>
		onPick({ kind: "icon", name, color });
	const random = () => {
		if (tab === "icons") return chooseIcon(pick(channelIconNames));
		if (tab === "custom" && custom.workspaceId && custom.items.length)
			return chooseTile(
				customTile(pick(custom.items), custom.workspaceId as string),
			);
		if (index.data) {
			const id = pick(index.data.emoji)[0];
			chooseTile({
				key: id,
				label: id,
				src: emojiSource(id),
				pick: { kind: "emoji", id },
			});
		}
	};
	return (
		<div className="flex w-[21.5rem] flex-col">
			<div className="flex items-center gap-1 border-b pb-2">
				<div role="tablist" aria-label="Emoji type" className="flex gap-1">
					{tabs.map((item) => (
						<Button
							key={item}
							type="button"
							role="tab"
							size="sm"
							variant="ghost"
							aria-selected={tab === item}
							className="h-7 px-2.5 text-muted-foreground aria-selected:bg-foreground/[0.07] aria-selected:text-foreground"
							onClick={() => {
								setTab(item);
								setQuery("");
							}}
						>
							{tabLabels[item]}
						</Button>
					))}
				</div>
				{value && onRemove && (
					<Button
						type="button"
						size="sm"
						variant="ghost"
						className="ml-auto h-7 px-2.5 text-muted-foreground"
						onClick={onRemove}
					>
						Remove
					</Button>
				)}
			</div>
			<div className="flex items-center gap-1.5 pt-2">
				<div className="relative min-w-0 flex-1">
					<MagnifyingGlassIcon className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
					<Input
						autoFocus
						value={query}
						onChange={(event) => setQuery(event.target.value)}
						placeholder={tab === "icons" ? "Search icons" : "Search emoji"}
						aria-label={tab === "icons" ? "Search icons" : "Search emoji"}
						className="h-8 pl-8"
					/>
				</div>
				<Button
					type="button"
					size="icon-sm"
					variant="ghost"
					aria-label="Pick one at random"
					title="Random"
					className="text-muted-foreground"
					disabled={
						(tab === "emoji" && !index.data) ||
						(tab === "custom" && !custom.items.length)
					}
					onClick={random}
				>
					<SparkleIcon />
				</Button>
			</div>
			<div className="-mx-1 mt-1 h-72 overflow-y-auto overscroll-contain px-1">
				{tab === "emoji" && (
					<EmojiGrid
						query={query}
						custom={custom}
						selected={selected}
						onPick={chooseTile}
					/>
				)}
				{tab === "custom" && (
					<CustomGrid
						query={query}
						custom={custom}
						selected={selected}
						onPick={chooseTile}
						onAdded={(emoji) =>
							chooseTile(customTile(emoji, custom.workspaceId as string))
						}
					/>
				)}
				{tab === "icons" && (
					<IconGrid
						query={query}
						color={color}
						value={value}
						onColor={(next) => {
							setColor(next);
							if (value?.kind === "icon")
								onPick({ ...value, color: next }, true);
						}}
						onPick={chooseIcon}
					/>
				)}
			</div>
		</div>
	);
}
