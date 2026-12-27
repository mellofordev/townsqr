import { z } from "zod";
import { workspaceTarget } from "./model.ts";

export const maxCustomEmoji = 500;
export const customEmojiSize = 128;

export const customEmojiId = z.uuid();
export const customEmojiName = z
	.string()
	.trim()
	.toLowerCase()
	.regex(
		/^[a-z0-9_-]{2,32}$/,
		"Use 2–32 lowercase letters, numbers, dashes or underscores.",
	);

export const customEmoji = z.object({
	id: customEmojiId,
	name: z.string(),
	canRemove: z.boolean(),
});
export type CustomEmoji = z.infer<typeof customEmoji>;

export const newCustomEmoji = workspaceTarget.extend({
	name: customEmojiName,
	image: z
		.file()
		.mime("image/png")
		.max(96 * 1024),
});
export const customEmojiRef = workspaceTarget.extend({
	emojiId: customEmojiId,
});

// Custom emoji travel in text as :name:, the same way people type them.
export const shortcodePattern = /:([a-z0-9_-]{2,32}):/g;

export function shortcode(value: string) {
	return /^:([a-z0-9_-]{2,32}):$/.exec(value)?.[1] ?? null;
}

// One standard emoji (with modifiers, joiners and flags) or one :shortcode:.
export const emojiValue = z
	.string()
	.min(1)
	.max(48)
	.refine(
		(value) =>
			shortcode(value) !== null ||
			(/^[\p{Extended_Pictographic}\p{Emoji_Component}]+$/u.test(value) &&
				!/^[\p{ASCII}]+$/u.test(value)),
		"Choose an emoji.",
	);
