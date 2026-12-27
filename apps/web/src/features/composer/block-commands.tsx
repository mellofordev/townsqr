import { type Editor, Extension, type Range } from "@tiptap/core";
import { PluginKey } from "@tiptap/pm/state";
import { Suggestion, type SuggestionOptions } from "@tiptap/suggestion";
import type { ReactNode } from "react";
import {
	CodeBlockIcon,
	HeadingOneIcon,
	HeadingThreeIcon,
	HeadingTwoIcon,
	ListBulletsIcon,
	ListNumbersIcon,
	MinusIcon,
	QuotesIcon,
	TextAaIcon,
} from "#/components/icons.tsx";

type Chain = ReturnType<Editor["chain"]>;

export type BlockCommand = {
	id: string;
	label: string;
	icon: ReactNode;
	hint?: string;
	keywords?: string;
	run: (chain: Chain, editor: Editor) => void;
};

// The hint is the shortcut that makes the same block when typed on a new line.
export const blockCommands: BlockCommand[] = [
	{
		id: "text",
		label: "Text",
		icon: <TextAaIcon />,
		keywords: "paragraph plain",
		run: (chain) => chain.clearNodes().run(),
	},
	{
		id: "h1",
		label: "Heading 1",
		icon: <HeadingOneIcon />,
		hint: "#",
		keywords: "h1 title large",
		run: (chain) => chain.setHeading({ level: 1 }).run(),
	},
	{
		id: "h2",
		label: "Heading 2",
		icon: <HeadingTwoIcon />,
		hint: "##",
		keywords: "h2 subtitle medium",
		run: (chain) => chain.setHeading({ level: 2 }).run(),
	},
	{
		id: "h3",
		label: "Heading 3",
		icon: <HeadingThreeIcon />,
		hint: "###",
		keywords: "h3 small",
		run: (chain) => chain.setHeading({ level: 3 }).run(),
	},
	{
		id: "bullets",
		label: "Bulleted list",
		icon: <ListBulletsIcon />,
		hint: "-",
		keywords: "unordered points ul",
		run: (chain, editor) =>
			(editor.isActive("bulletList") ? chain : chain.toggleBulletList()).run(),
	},
	{
		id: "numbers",
		label: "Numbered list",
		icon: <ListNumbersIcon />,
		hint: "1.",
		keywords: "ordered steps ol",
		run: (chain, editor) =>
			(editor.isActive("orderedList")
				? chain
				: chain.toggleOrderedList()
			).run(),
	},
	{
		id: "quote",
		label: "Quote",
		icon: <QuotesIcon />,
		hint: ">",
		keywords: "blockquote citation",
		run: (chain, editor) =>
			(editor.isActive("blockquote") ? chain : chain.setBlockquote()).run(),
	},
	{
		id: "code",
		label: "Code block",
		icon: <CodeBlockIcon />,
		hint: "```",
		keywords: "snippet pre",
		run: (chain) => chain.setCodeBlock().run(),
	},
	{
		id: "divider",
		label: "Divider",
		icon: <MinusIcon />,
		hint: "---",
		keywords: "horizontal rule line separator hr",
		run: (chain) => chain.setHorizontalRule().run(),
	},
];

export function matchCommands(commands: BlockCommand[], query: string) {
	const term = query.toLowerCase();
	return commands.filter(({ label, keywords = "" }) => {
		const name = label.toLowerCase();
		return (
			name.replaceAll(" ", "").startsWith(term) ||
			`${name} ${keywords}`.split(" ").some((word) => word.startsWith(term))
		);
	});
}

export const inCode = (editor: Editor) =>
	editor.isActive("codeBlock") || editor.isActive("code");

export function slashCommands(
	render: SuggestionOptions<unknown, BlockCommand>["render"],
) {
	return Extension.create({
		name: "slashCommands",
		addProseMirrorPlugins() {
			return [
				Suggestion<unknown, BlockCommand>({
					editor: this.editor,
					pluginKey: new PluginKey("slashCommands"),
					char: "/",
					allow: ({ editor }) => !inCode(editor),
					command: ({
						editor,
						range,
						props,
					}: {
						editor: Editor;
						range: Range;
						props: BlockCommand;
					}) => props.run(editor.chain().focus().deleteRange(range), editor),
					render,
				}),
			];
		},
	});
}
