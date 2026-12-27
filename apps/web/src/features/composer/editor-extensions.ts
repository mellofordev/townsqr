import type { AnyExtension } from "@tiptap/core";
import { Placeholder, Selection } from "@tiptap/extensions";
import { Slice } from "@tiptap/pm/model";
import type { EditorView } from "@tiptap/pm/view";
import StarterKit from "@tiptap/starter-kit";
import { toContent } from "@townsqr/contract/rich-text";
import { CustomEmojiNode } from "#/features/composer/custom-emoji-node.ts";

// Everything here has a counterpart in the stored text format.
export function richTextExtensions(
	placeholder: string,
	lineHint: string,
): AnyExtension[] {
	return [
		StarterKit.configure({
			heading: { levels: [1, 2, 3] },
			underline: false,
			link: {
				openOnClick: false,
				defaultProtocol: "https",
				protocols: ["http", "https", "mailto"],
				shouldAutoLink: (url) => /^https?:\/\//u.test(url),
				isAllowedUri: (url) => /^(?:https?:\/\/|mailto:)/iu.test(url),
			},
			trailingNode: {
				notAfter: [
					"heading",
					"bulletList",
					"orderedList",
					"blockquote",
					"codeBlock",
				],
			},
		}),
		Placeholder.configure({
			placeholder: ({ editor, node }) => {
				if (node.type.name === "heading") return `Heading ${node.attrs.level}`;
				return editor.isEmpty ? placeholder : lineHint;
			},
		}),
		Selection.configure({ className: "ui-held-selection" }),
		CustomEmojiNode,
	];
}

// Pasted plain text goes through the same parser as stored posts.
export function parsePastedText(text: string, view: EditorView) {
	const { content } = view.state.schema.nodeFromJSON(
		toContent(text.replace(/\r\n?/gu, "\n")),
	);
	const open = (type?: string) => Number(type === "paragraph");
	return new Slice(
		content,
		open(content.firstChild?.type.name),
		open(content.lastChild?.type.name),
	);
}

export function webAddress(value: string) {
	const text = value.trim();
	if (!text) return null;
	if (/^mailto:[^\s@]+@[^\s@]+$/iu.test(text)) return text;
	if (/^[^\s@/:]+@[^\s@/:]+\.[^\s@/:]+$/u.test(text)) return `mailto:${text}`;
	const address = /^[a-z][a-z\d+.-]*:/iu.test(text) ? text : `https://${text}`;
	if (!/^https?:\/\//iu.test(address) || !URL.canParse(address)) return null;
	return address === text || new URL(address).hostname.includes(".")
		? address
		: null;
}
