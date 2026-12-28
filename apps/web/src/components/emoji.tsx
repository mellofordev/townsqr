import { useQuery } from "@tanstack/react-query";
import { customEmojiOptions } from "@townsqr/client/emoji";
import { type CustomEmoji, shortcode } from "@townsqr/contract/emoji";
import { createContext, type ReactNode, useContext, useState } from "react";
import { api } from "#/lib/api.ts";
import { cn } from "#/lib/utils.ts";
import { useWorkspace } from "#/store/workspace.ts";

export function emojiSource(id: string) {
	return `/emoji/${id}.png`;
}

export function emojiText(id: string) {
	return String.fromCodePoint(...id.split("-").map((hex) => parseInt(hex, 16)));
}

export function emojiId(text: string) {
	return Array.from(text, (char) =>
		(char.codePointAt(0) ?? 0).toString(16).padStart(4, "0"),
	).join("-");
}

export function customEmojiSource(workspaceId: string, id: string) {
	return `/api/emoji?workspace=${encodeURIComponent(workspaceId)}&id=${id}`;
}

export type CustomEmojiSet = {
	workspaceId: string | null;
	items: CustomEmoji[];
	byName: Map<string, CustomEmoji>;
	byId: Map<string, CustomEmoji>;
	loaded: boolean;
};

const CustomEmojiContext = createContext<CustomEmojiSet>({
	workspaceId: null,
	items: [],
	byName: new Map(),
	byId: new Map(),
	loaded: false,
});

export function CustomEmojiProvider({ children }: { children: ReactNode }) {
	const workspace = useWorkspace();
	const { data: items = [], isSuccess } = useQuery(
		customEmojiOptions(api, workspace),
	);
	return (
		<CustomEmojiContext
			value={{
				workspaceId: workspace.id,
				items,
				byName: new Map(items.map((item) => [item.name, item])),
				byId: new Map(items.map((item) => [item.id, item])),
				loaded: isSuccess,
			}}
		>
			{children}
		</CustomEmojiContext>
	);
}

export function useCustomEmoji() {
	return useContext(CustomEmojiContext);
}

const inline = "inline-block size-[1.25em] align-[-0.25em] select-none";

export function EmojiImage({
	id,
	className,
}: {
	id: string;
	className?: string;
}) {
	return (
		<img
			src={emojiSource(id)}
			alt={emojiText(id)}
			draggable={false}
			decoding="async"
			className={cn("size-4 shrink-0 select-none", className)}
		/>
	);
}

function NativeEmoji({
	text,
	className,
}: {
	text: string;
	className?: string;
}) {
	const [failed, setFailed] = useState(false);
	if (failed) return <span className={className}>{text}</span>;
	return (
		<img
			src={emojiSource(emojiId(text))}
			alt={text}
			draggable={false}
			decoding="async"
			className={cn(inline, className)}
			onError={() => setFailed(true)}
		/>
	);
}

function CustomEmojiImage({
	emoji,
	workspaceId,
	className,
}: {
	emoji: CustomEmoji;
	workspaceId: string;
	className?: string;
}) {
	return (
		<img
			src={customEmojiSource(workspaceId, emoji.id)}
			alt={`:${emoji.name}:`}
			title={`:${emoji.name}:`}
			draggable={false}
			decoding="async"
			className={cn(inline, "object-contain", className)}
		/>
	);
}

// A reaction or status value: one standard emoji or one :shortcode:.
export function Emoji({
	value,
	className,
}: {
	value: string;
	className?: string;
}) {
	const custom = useCustomEmoji();
	const name = shortcode(value);
	if (name === null) return <NativeEmoji text={value} className={className} />;
	const emoji = custom.byName.get(name);
	return emoji && custom.workspaceId ? (
		<CustomEmojiImage
			emoji={emoji}
			workspaceId={custom.workspaceId}
			className={className}
		/>
	) : (
		<span className={className}>{value}</span>
	);
}

const emojiPart = String.raw`(?:\p{Emoji_Presentation}|\p{Extended_Pictographic}\uFE0F)\p{Emoji_Modifier}?`;
const emojiPattern = new RegExp(
	String.raw`:([a-z0-9_-]{2,32}):|\p{Regional_Indicator}{2}|[#*0-9]\uFE0F\u20E3|${emojiPart}(?:\u200D\p{Extended_Pictographic}\uFE0F?\p{Emoji_Modifier}?)*`,
	"gu",
);

export function emojify(
	text: string,
	custom: CustomEmojiSet,
	key = "",
): ReactNode[] | string {
	const parts: ReactNode[] = [];
	let cursor = 0;
	for (const match of text.matchAll(emojiPattern)) {
		const [token, name] = match;
		const emoji = name ? custom.byName.get(name) : undefined;
		if (name && !(emoji && custom.workspaceId)) continue;
		parts.push(text.slice(cursor, match.index));
		parts.push(
			emoji && custom.workspaceId ? (
				<CustomEmojiImage
					key={`${key}${match.index}`}
					emoji={emoji}
					workspaceId={custom.workspaceId}
				/>
			) : (
				<NativeEmoji key={`${key}${match.index}`} text={token} />
			),
		);
		cursor = match.index + token.length;
	}
	if (!cursor) return text;
	parts.push(text.slice(cursor));
	return parts;
}

export function EmojiText({ text }: { text: string }) {
	return emojify(text, useCustomEmoji());
}
