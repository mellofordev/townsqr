import { useQuery } from "@tanstack/react-query";
import Mention from "@tiptap/extension-mention";
import { Placeholder } from "@tiptap/extensions";
import { EditorContent, useEditor, useEditorState } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { mentionOptions } from "@townsqr/client/feed";
import { maxBodyLength } from "@townsqr/contract/model";
import {
	includesMention,
	type Mention as MentionPerson,
	maxMentions,
	reactions,
} from "@townsqr/contract/posts";
import type { Channel } from "@townsqr/contract/workspace";
import {
	type ReactNode,
	type RefObject,
	useEffect,
	useId,
	useRef,
	useState,
} from "react";
import { toast } from "sonner";
import {
	AtIcon,
	CodeIcon,
	PaperclipIcon,
	SmileyIcon,
	TextAaIcon,
	TextBIcon,
	TextItalicIcon,
} from "#/components/icons.tsx";
import { PendingFiles } from "#/components/media/pending-files.tsx";
import { Button } from "#/components/ui/button.tsx";
import { Picker, Tool } from "#/features/composer/editor-tools.tsx";
import { MentionList } from "#/features/composer/mention-list.tsx";
import { toBody, toContent } from "#/features/composer/rich-text.ts";
import type { useComposer } from "#/features/composer/use-composer.ts";
import { api } from "#/lib/api.ts";
import { cn } from "#/lib/utils.ts";

type Suggestion = {
	query: string;
	command: (person: { id: string; label: string }) => void;
};

const emoji = [
	...reactions,
	"🔥",
	"🙌",
	"🚀",
	"✅",
	"💡",
	"✨",
	"👋",
	"😊",
	"🤔",
	"🙏",
	"💯",
	"😅",
];

export function MessageEditor({
	draft,
	channelId,
	field,
	label,
	placeholder,
	postTool,
	actions,
	onEscape,
}: {
	draft: ReturnType<typeof useComposer>;
	channelId?: Channel["id"];
	field: RefObject<HTMLElement | null>;
	label: string;
	placeholder: string;
	postTool?: ReactNode;
	actions?: ReactNode;
	onEscape?: () => void;
}) {
	const isPost = !actions;
	const { workspace, body, setBody, send } = draft;
	const upload = useRef<HTMLInputElement>(null);
	const [format, setFormat] = useState(false);
	const [suggestion, setSuggestion] = useState<Suggestion | null>(null);
	const [index, setIndex] = useState(0);
	const listId = useId();
	const people = useQuery({
		...mentionOptions(api, workspace, channelId, suggestion?.query ?? ""),
		enabled: !!suggestion && !!channelId,
	});
	const options = people.data ?? [];

	function choose(person: MentionPerson) {
		if (!suggestion) return;
		const retained = draft.people.filter(
			(item) =>
				item.memberId !== person.memberId && includesMention(body, item),
		);
		if (retained.length >= maxMentions) {
			setSuggestion(null);
			toast.error(`Mention up to ${maxMentions} people per message.`, {
				id: "mention-count",
			});
			return;
		}
		suggestion.command({ id: person.memberId, label: person.name });
		draft.setPeople([...retained, person]);
	}

	// ProseMirror plugins are created once; these read the latest render.
	const latest = useRef({
		body,
		channelId,
		suggestion,
		onEscape,
		addFiles: draft.addFiles,
		keys: (_event: KeyboardEvent): boolean => false,
	});
	latest.current = {
		body,
		channelId,
		suggestion,
		onEscape,
		addFiles: draft.addFiles,
		keys(event) {
			if (event.key === "Escape") {
				setSuggestion(null);
				return true;
			}
			if (
				options.length &&
				(event.key === "ArrowDown" || event.key === "ArrowUp")
			) {
				const next =
					(index + (event.key === "ArrowDown" ? 1 : -1) + options.length) %
					options.length;
				setIndex(next);
				document
					.getElementById(`${listId}-${next}`)
					?.scrollIntoView({ block: "nearest" });
				return true;
			}
			const person = options[index];
			if (person && (event.key === "Enter" || event.key === "Tab")) {
				choose(person);
				return true;
			}
			return false;
		},
	};

	const editor = useEditor({
		extensions: [
			StarterKit.configure({
				blockquote: false,
				bulletList: false,
				codeBlock: false,
				heading: false,
				horizontalRule: false,
				link: false,
				listItem: false,
				listKeymap: false,
				orderedList: false,
				strike: false,
				underline: false,
				trailingNode: false,
			}),
			Placeholder.configure({ placeholder }),
			Mention.configure({
				HTMLAttributes: {
					class: "rounded bg-foreground/[0.08] px-1 font-medium",
				},
				renderText: ({ node }) => `@${node.attrs.label}`,
				suggestion: {
					char: "@",
					allow: () => !!latest.current.channelId,
					items: () => [],
					render: () => ({
						onStart: ({ query, command }) => {
							setIndex(0);
							setSuggestion({ query, command });
						},
						onUpdate: ({ query, command }) => {
							setIndex(0);
							setSuggestion({ query, command });
						},
						onKeyDown: ({ event }) => latest.current.keys(event),
						onExit: () => setSuggestion(null),
					}),
				},
			}),
		],
		content: toContent(body, draft.people),
		editorProps: {
			attributes: {
				"aria-label": label,
				"aria-multiline": "true",
				"aria-autocomplete": "list",
				role: "textbox",
				class: cn(
					"ui-editor block w-full overflow-y-auto overscroll-y-contain whitespace-pre-wrap outline-none [overflow-wrap:anywhere]",
					isPost
						? "h-(--composer-height) min-h-16 px-1 leading-relaxed sm:text-body"
						: "min-h-9 max-h-[min(12rem,25dvh)] px-2 py-1.5 leading-[1.5] md:text-body",
				),
			},
			handleKeyDown: (view, event) => {
				if (latest.current.suggestion || event.isComposing) return false;
				if (event.key === "Escape") {
					latest.current.onEscape?.();
					return false;
				}
				if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
					view.dom.closest("form")?.requestSubmit();
					return true;
				}
				return false;
			},
			handleDOMEvents: {
				paste: (view, event) => {
					const data = event.clipboardData;
					if (!data) return false;
					if (data.files.length) {
						event.preventDefault();
						latest.current.addFiles(data.files);
						return true;
					}
					const { from, to } = view.state.selection;
					const selected = view.state.doc.textBetween(from, to, "\n").length;
					const pasted = data.getData("text/plain").length;
					if (latest.current.body.length + pasted - selected > maxBodyLength) {
						event.preventDefault();
						toast.error(
							"The pasted text would take this message over 20,000 characters.",
							{ id: "message-length" },
						);
						return true;
					}
					return false;
				},
				drop: (_view, event) => !!event.dataTransfer?.files.length,
			},
		},
		onCreate: ({ editor }) => {
			field.current = editor.view.dom;
		},
		onUpdate: ({ editor }) => setBody(toBody(editor.getJSON())),
	});

	const marks = useEditorState({
		editor,
		selector: ({ editor }) => ({
			bold: editor?.isActive("bold") ?? false,
			italic: editor?.isActive("italic") ?? false,
			code: editor?.isActive("code") ?? false,
		}),
	});

	useEffect(() => {
		if (editor && body === "" && !editor.isEmpty)
			editor.commands.clearContent();
	}, [editor, body]);

	useEffect(() => {
		editor?.setEditable(!send.isPending, false);
	}, [editor, send.isPending]);

	useEffect(() => {
		const dom = editor?.view.dom;
		if (!dom) return;
		const active = suggestion && options[index];
		if (suggestion) dom.setAttribute("aria-controls", listId);
		else dom.removeAttribute("aria-controls");
		if (active) dom.setAttribute("aria-activedescendant", `${listId}-${index}`);
		else dom.removeAttribute("aria-activedescendant");
	}, [editor, suggestion, options, index, listId]);

	function insert(content: string) {
		if (!editor || send.isPending) return;
		if (body.length + content.length > maxBodyLength) {
			toast.error("Your message can contain up to 20,000 characters.", {
				id: "message-length",
			});
			return;
		}
		editor.chain().focus().insertContent(content).run();
	}

	function mention() {
		if (!editor) return;
		const { $from } = editor.state.selection;
		const before = $from.parent.textBetween(
			Math.max(0, $from.parentOffset - 1),
			$from.parentOffset,
			undefined,
			" ",
		);
		insert(before && !/\s/.test(before) ? " @" : "@");
	}

	return (
		<>
			{format && editor && (
				<div
					data-corner="top-left"
					className="flex items-center gap-0.5 text-muted-foreground"
				>
					<Tool
						label="Bold"
						pressed={marks?.bold}
						action={() => editor.chain().focus().toggleBold().run()}
					>
						<TextBIcon />
					</Tool>
					<Tool
						label="Italic"
						pressed={marks?.italic}
						action={() => editor.chain().focus().toggleItalic().run()}
					>
						<TextItalicIcon />
					</Tool>
					<Tool
						label="Inline code"
						pressed={marks?.code}
						action={() => editor.chain().focus().toggleCode().run()}
					>
						<CodeIcon />
					</Tool>
				</div>
			)}
			<EditorContent editor={editor} data-corner="top-left" data-editor="" />
			{suggestion && (
				<MentionList
					field={field}
					isPost={isPost}
					listId={listId}
					options={options}
					index={index}
					setIndex={setIndex}
					choose={choose}
					status={people.status}
				/>
			)}
			{draft.files.length > 0 && (
				<PendingFiles
					files={draft.files}
					remove={draft.removeFile}
					disabled={send.isPending}
					selected={draft.preview}
					select={draft.setPreview}
				/>
			)}
			<input
				hidden
				ref={upload}
				type="file"
				multiple
				aria-label="Choose files"
				disabled={send.isPending}
				onChange={(event) => {
					draft.addFiles(event.currentTarget.files);
					event.currentTarget.value = "";
				}}
			/>
			<div className="ui-message-tools mt-0.5 flex shrink-0 flex-wrap items-center gap-1 text-muted-foreground">
				<fieldset
					data-corner="bottom-left"
					disabled={send.isPending}
					className="flex min-w-0 flex-wrap items-center sm:gap-0.5"
				>
					<Tool label="Attach files" action={() => upload.current?.click()}>
						<PaperclipIcon className="size-[18px]" />
					</Tool>
					<Tool label="Mention someone" action={mention}>
						<AtIcon className="size-[18px]" />
					</Tool>
					<Picker
						label="Add emoji"
						icon={<SmileyIcon className="size-[18px]" />}
					>
						{(close) => (
							<div className="grid grid-cols-6 gap-0.5">
								{emoji.map((item) => (
									<Button
										type="button"
										size="icon"
										variant="ghost"
										className="text-lg"
										key={item}
										onClick={() => {
											close();
											insert(item);
										}}
									>
										{item}
									</Button>
								))}
							</div>
						)}
					</Picker>
					<span className="mx-1 h-4 w-px bg-foreground/10" />
					<Tool
						label="Formatting"
						pressed={format}
						action={() => setFormat(!format)}
					>
						<TextAaIcon className="size-[18px]" />
					</Tool>
					{postTool}
				</fieldset>
				<div
					data-corner="bottom-right"
					className="ml-auto flex items-center gap-1 empty:hidden"
				>
					{body.length >= maxBodyLength - 500 && (
						<output className="text-xs tabular-nums">
							{maxBodyLength - body.length} left
						</output>
					)}
					{actions}
				</div>
			</div>
		</>
	);
}
