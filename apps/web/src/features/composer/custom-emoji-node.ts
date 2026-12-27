import { mergeAttributes, Node } from "@tiptap/core";

export const CustomEmojiNode = Node.create({
	name: "customEmoji",
	group: "inline",
	inline: true,
	atom: true,
	selectable: false,
	addAttributes() {
		return {
			id: { default: null },
			name: { default: null },
			src: { default: null },
		};
	},
	parseHTML() {
		return [{ tag: "img[data-custom-emoji]" }];
	},
	renderHTML({ node, HTMLAttributes }) {
		const label = `:${node.attrs.name}:`;
		return [
			"img",
			mergeAttributes(HTMLAttributes, {
				"data-custom-emoji": "",
				src: node.attrs.src,
				alt: label,
				title: label,
				draggable: "false",
				class:
					"inline-block size-[1.25em] align-[-0.25em] object-contain select-none",
			}),
		];
	},
	renderText({ node }) {
		return `:${node.attrs.name}:`;
	},
});
