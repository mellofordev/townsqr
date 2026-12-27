import { posToDOMRect } from "@tiptap/core";
import { TextSelection } from "@tiptap/pm/state";
import { type Editor, useEditorState } from "@tiptap/react";
import {
	type ReactNode,
	type RefObject,
	useEffect,
	useMemo,
	useState,
} from "react";
import {
	CodeIcon,
	HeadingOneIcon,
	HeadingTwoIcon,
	LinkSimpleIcon,
	ListBulletsIcon,
	ListNumbersIcon,
	QuotesIcon,
	TextBIcon,
	TextItalicIcon,
	TextStrikethroughIcon,
} from "#/components/icons.tsx";
import { Button } from "#/components/ui/button.tsx";
import { Popover, PopoverContent } from "#/components/ui/popover.tsx";
import { webAddress } from "#/features/composer/editor-extensions.ts";
import { Tool } from "#/features/composer/editor-tools.tsx";

type Chain = ReturnType<Editor["chain"]>;
type Format = {
	id: string;
	label: string;
	icon: ReactNode;
	active: (editor: Editor) => boolean;
	toggle: (chain: Chain) => Chain;
};

const marks: Format[] = [
	{
		id: "bold",
		label: "Bold",
		icon: <TextBIcon />,
		active: (editor) => editor.isActive("bold"),
		toggle: (chain) => chain.toggleBold(),
	},
	{
		id: "italic",
		label: "Italic",
		icon: <TextItalicIcon />,
		active: (editor) => editor.isActive("italic"),
		toggle: (chain) => chain.toggleItalic(),
	},
	{
		id: "strike",
		label: "Strikethrough",
		icon: <TextStrikethroughIcon />,
		active: (editor) => editor.isActive("strike"),
		toggle: (chain) => chain.toggleStrike(),
	},
	{
		id: "code",
		label: "Inline code",
		icon: <CodeIcon />,
		active: (editor) => editor.isActive("code"),
		toggle: (chain) => chain.toggleCode(),
	},
];

const blocks: Format[] = [
	{
		id: "h1",
		label: "Heading 1",
		icon: <HeadingOneIcon />,
		active: (editor) => editor.isActive("heading", { level: 1 }),
		toggle: (chain) => chain.toggleHeading({ level: 1 }),
	},
	{
		id: "h2",
		label: "Heading 2",
		icon: <HeadingTwoIcon />,
		active: (editor) => editor.isActive("heading", { level: 2 }),
		toggle: (chain) => chain.toggleHeading({ level: 2 }),
	},
	{
		id: "bullets",
		label: "Bulleted list",
		icon: <ListBulletsIcon />,
		active: (editor) => editor.isActive("bulletList"),
		toggle: (chain) => chain.toggleBulletList(),
	},
	{
		id: "numbers",
		label: "Numbered list",
		icon: <ListNumbersIcon />,
		active: (editor) => editor.isActive("orderedList"),
		toggle: (chain) => chain.toggleOrderedList(),
	},
	{
		id: "quote",
		label: "Quote",
		icon: <QuotesIcon />,
		active: (editor) => editor.isActive("blockquote"),
		toggle: (chain) => chain.toggleBlockquote(),
	},
];

const formats = [...marks, ...blocks];
const divider = <span className="mx-0.5 h-4 w-px shrink-0 bg-foreground/10" />;

export type FormatBarControls = {
	// Both report whether there was anything to act on.
	dismiss: () => boolean;
	link: () => boolean;
};

// Floats over highlighted text. It never takes focus, except to type a link.
export function FormatBar({
	editor,
	controls,
}: {
	editor: Editor;
	controls: RefObject<FormatBarControls | null>;
}) {
	const { from, to, selected, focused, linked, active } = useEditorState({
		editor,
		selector: ({ editor }) => {
			const { selection, doc } = editor.state;
			const { from, to } = selection;
			return {
				from,
				to,
				selected:
					selection instanceof TextSelection &&
					doc.textBetween(from, to, " ", " ").trim() !== "" &&
					!editor.isActive("codeBlock"),
				focused: editor.isFocused,
				linked: editor.isActive("link"),
				active: formats
					.filter((format) => format.active(editor))
					.map(({ id }) => id),
			};
		},
	});
	const range = `${from}-${to}`;
	const [dismissed, setDismissed] = useState<string | null>(null);
	const [selecting, setSelecting] = useState(false);
	const [linking, setLinking] = useState(false);
	const open =
		linking ||
		(selected &&
			focused &&
			!selecting &&
			dismissed !== range &&
			editor.isEditable);

	// Wait for the drag to end instead of chasing the pointer.
	useEffect(() => {
		const dom = editor.view.dom;
		const down = () => {
			setSelecting(true);
			setDismissed(null);
		};
		const up = () => setSelecting(false);
		dom.addEventListener("pointerdown", down);
		window.addEventListener("pointerup", up);
		window.addEventListener("pointercancel", up);
		return () => {
			dom.removeEventListener("pointerdown", down);
			window.removeEventListener("pointerup", up);
			window.removeEventListener("pointercancel", up);
		};
	}, [editor]);

	// Keeps the text highlighted while the address field has focus.
	useEffect(() => {
		editor.view.dom.toggleAttribute("data-linking", linking);
	}, [editor, linking]);

	useEffect(() => {
		controls.current = {
			dismiss: () => {
				if (open) setDismissed(range);
				return open;
			},
			link: () => {
				const linkable = selected || linked;
				if (linkable) setLinking(true);
				return linkable;
			},
		};
		return () => {
			controls.current = null;
		};
	}, [controls, open, range, selected, linked]);

	const shape = active.join();
	// biome-ignore lint/correctness/useExhaustiveDependencies: a new block type moves the same range
	const anchor = useMemo(
		() => ({
			getBoundingClientRect: () => posToDOMRect(editor.view, from, to),
			contextElement: editor.view.dom.firstElementChild ?? editor.view.dom,
		}),
		[editor, from, to, shape],
	);

	const tools = (items: Format[]) =>
		items.map(({ id, label, icon, toggle }) => (
			<Tool
				key={id}
				size="icon-sm"
				label={label}
				pressed={active.includes(id)}
				action={() => toggle(editor.chain().focus()).run()}
			>
				{icon}
			</Tool>
		));

	return (
		<Popover open={open}>
			<PopoverContent
				anchor={anchor}
				// Phones put their own copy menu above the selection.
				side={
					window.matchMedia?.("(pointer: coarse)").matches ? "bottom" : "top"
				}
				align="center"
				initialFocus={false}
				finalFocus={false}
				aria-label="Formatting"
				data-format-bar=""
				onMouseDown={(event) => {
					if (!(event.target instanceof HTMLInputElement))
						event.preventDefault();
				}}
				className="ui-popup flex max-w-[calc(100vw-1rem)] items-center gap-0.5 overflow-x-auto p-1 text-muted-foreground"
			>
				{linking ? (
					<LinkForm
						editor={editor}
						linked={linked}
						close={() => {
							setLinking(false);
							setDismissed(null);
						}}
					/>
				) : (
					<>
						{tools(marks)}
						<Tool
							size="icon-sm"
							label="Link"
							pressed={linked}
							action={() => setLinking(true)}
						>
							<LinkSimpleIcon />
						</Tool>
						{divider}
						{tools(blocks)}
					</>
				)}
			</PopoverContent>
		</Popover>
	);
}

function LinkForm({
	editor,
	linked,
	close,
}: {
	editor: Editor;
	linked: boolean;
	close: () => void;
}) {
	const [value, setValue] = useState(() =>
		String(editor.getAttributes("link").href ?? ""),
	);
	const [invalid, setInvalid] = useState(false);
	const chain = () => editor.chain().focus().extendMarkRange("link");

	function apply() {
		const href = webAddress(value);
		if (!href) {
			setInvalid(true);
			return;
		}
		chain().setLink({ href }).run();
		close();
	}

	return (
		<>
			<input
				// biome-ignore lint/a11y/noAutofocus: opened by asking for this field
				autoFocus
				aria-label="Link address"
				aria-invalid={invalid}
				placeholder="Paste a link"
				inputMode="url"
				value={value}
				className="h-7 w-56 min-w-0 bg-transparent px-2 text-sm text-foreground outline-none placeholder:text-muted-foreground/70 aria-invalid:text-destructive pointer-coarse:h-9 pointer-coarse:text-base"
				onChange={(event) => {
					setValue(event.target.value);
					setInvalid(false);
				}}
				onBlur={(event) => {
					const next = event.relatedTarget;
					if (!next?.closest("[data-format-bar]")) close();
				}}
				onKeyDown={(event) => {
					if (event.key !== "Enter" && event.key !== "Escape") return;
					event.preventDefault();
					event.stopPropagation();
					if (event.key === "Enter") return apply();
					editor.commands.focus();
					close();
				}}
			/>
			{linked && (
				<Button
					type="button"
					variant="ghost"
					size="sm"
					onClick={() => {
						chain().unsetLink().run();
						close();
					}}
				>
					Remove
				</Button>
			)}
			<Button type="button" size="sm" onClick={apply}>
				{linked ? "Save" : "Add"}
			</Button>
		</>
	);
}
