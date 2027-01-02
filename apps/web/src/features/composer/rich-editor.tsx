import { useQuery } from "@tanstack/react-query";
import Mention from "@tiptap/extension-mention";
import { EditorContent, useEditor } from "@tiptap/react";
import type { SuggestionProps } from "@tiptap/suggestion";
import { mentionOptions } from "@townsqr/client/feed";
import { type AgentKind, agentProducts } from "@townsqr/contract/agents";
import { maxBodyLength } from "@townsqr/contract/model";
import {
	includesMention,
	type Mention as MentionPerson,
	maxMentions,
} from "@townsqr/contract/posts";
import { toBody, toContent } from "@townsqr/contract/rich-text";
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
import { AgentLogo } from "#/components/agent-logo.tsx";
import { Avatar } from "#/components/avatar.tsx";
import {
	customEmojiSource,
	emojiText,
	useCustomEmoji,
} from "#/components/emoji.tsx";
import {
	AtIcon,
	PaperclipIcon,
	PlusIcon,
	SmileyIcon,
} from "#/components/icons.tsx";
import { PendingFiles } from "#/components/media/pending-files.tsx";
import {
	type BlockCommand,
	blockCommands,
	inCode,
	matchCommands,
	slashCommands,
} from "#/features/composer/block-commands.tsx";
import {
	parsePastedText,
	richTextExtensions,
} from "#/features/composer/editor-extensions.ts";
import { Picker, Tool } from "#/features/composer/editor-tools.tsx";
import {
	FormatBar,
	type FormatBarControls,
} from "#/features/composer/format-bar.tsx";
import { SuggestionMenu } from "#/features/composer/suggestion-menu.tsx";
import type { Composer } from "#/features/composer/use-composer.ts";
import { type EmojiPick, EmojiPicker } from "#/features/emoji/emoji-picker.tsx";
import { api } from "#/lib/api.ts";
import { cn } from "#/lib/utils.ts";

type Suggestion = { query: string; caret: () => DOMRect | null } & (
	| {
			kind: "mention";
			command: (person: { id: string; label: string }) => void;
	  }
	| { kind: "block"; command: (block: BlockCommand) => void }
);

export type MentionCandidate = MentionPerson & {
	image?: string;
	agent?: AgentKind;
};

const mentionStatus = {
	pending: "Looking up people…",
	error: "Couldn’t load people.",
	success: "No matching people",
};

export type TextDraft = Pick<
	Composer,
	"workspace" | "body" | "setBody" | "people" | "setPeople"
> & { send: { isPending: boolean } };

// The one editor behind posts, comments, replies and edits. A draft that takes
// files gets the attachment tools. Highlighting text floats the formatting bar,
// `/` inserts blocks and `@` mentions people.
export function RichEditor({
	size,
	draft,
	channelId,
	field,
	label,
	placeholder,
	tools,
	actions,
	onEscape,
	editing = false,
	candidates,
	sendOnEnter = false,
}: {
	size: "post" | "comment";
	draft: TextDraft | Composer;
	channelId?: Channel["id"];
	field: RefObject<HTMLElement | null>;
	label: string;
	placeholder: string;
	tools?: ReactNode;
	actions: ReactNode;
	onEscape?: () => void;
	editing?: boolean;
	// Who can be tagged, when that is not decided by a channel.
	candidates?: readonly MentionCandidate[];
	// Enter sends and Shift+Enter starts a new line, as in a chat.
	sendOnEnter?: boolean;
}) {
	const isPost = size === "post";
	const media = "addFiles" in draft ? draft : null;
	const { workspace, body, setBody, send } = draft;
	const upload = useRef<HTMLInputElement>(null);
	const bar = useRef<FormatBarControls>(null);
	const [suggestion, setSuggestion] = useState<Suggestion | null>(null);
	const [index, setIndex] = useState(0);
	const listId = useId();
	const mentioning = suggestion?.kind === "mention";
	const people = useQuery({
		...mentionOptions(
			api,
			workspace,
			channelId,
			mentioning ? suggestion.query : "",
		),
		enabled: mentioning && !!channelId,
	});
	const wanted = mentioning ? suggestion.query.toLowerCase() : "";
	const found = candidates
		? candidates.filter(({ name }) => name.toLowerCase().includes(wanted))
		: (people.data ?? []);
	const canMention = !!channelId || !!candidates;
	const custom = useCustomEmoji();

	const commands: BlockCommand[] = [
		...blockCommands,
		{
			id: "mention",
			label: "Mention someone",
			icon: <AtIcon />,
			hint: "@",
			keywords: "person tag",
			run: (chain) => chain.insertContent("@").run(),
		},
	];
	if (media)
		commands.push({
			id: "attach",
			label: "Attach files",
			icon: <PaperclipIcon />,
			keywords: "image photo video upload",
			run: (chain) => {
				chain.run();
				upload.current?.click();
			},
		});
	const blocks =
		suggestion?.kind === "block"
			? matchCommands(commands, suggestion.query)
			: [];
	const options = mentioning
		? found.map((person) => ({
				id: person.memberId,
				label: person.name,
				detail: person.agent && (
					<>
						<AgentLogo kind={person.agent} className="size-3.5" />
						{agentProducts[person.agent]}
					</>
				),
				icon: (
					<Avatar
						name={person.name}
						image={person.image}
						agent={person.agent}
						className="size-6 text-xs"
					/>
				),
			}))
		: blocks;
	const taggable = candidates ? "Your agents" : "People in this channel";
	const menuLabel = mentioning ? taggable : "Commands";
	// A slash that matches no command is just text, such as a file path.
	const menu = mentioning || blocks.length ? suggestion : null;

	function choose(at: number) {
		const block = blocks[at];
		const person = found[at];
		if (suggestion?.kind === "block" && block) suggestion.command(block);
		else if (mentioning && person) tag(person);
	}

	function tag(person: MentionPerson) {
		if (suggestion?.kind !== "mention") return;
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
		canMention,
		sendOnEnter,
		menu,
		onEscape,
		addFiles: media?.addFiles,
		keys: (_event: KeyboardEvent): boolean => false,
	});
	latest.current = {
		body,
		canMention,
		sendOnEnter,
		menu,
		onEscape,
		addFiles: media?.addFiles,
		keys(event) {
			if (event.key === "Escape") {
				event.stopPropagation();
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
			if (options[index] && (event.key === "Enter" || event.key === "Tab")) {
				choose(index);
				return true;
			}
			return false;
		},
	};

	function follow<Item>(
		read: (props: SuggestionProps<unknown, Item>) => Suggestion,
	) {
		const show = (props: SuggestionProps<unknown, Item>) => {
			setIndex(0);
			setSuggestion(read(props));
		};
		return () => ({
			onStart: show,
			onUpdate: show,
			onKeyDown: ({ event }: { event: KeyboardEvent }) =>
				latest.current.keys(event),
			onExit: () => setSuggestion(null),
		});
	}

	const written = useRef(body);
	const editor = useEditor({
		extensions: [
			...richTextExtensions(placeholder, isPost ? "Press / for commands" : ""),
			slashCommands(
				follow<BlockCommand>(({ query, command, clientRect }) => ({
					kind: "block",
					query,
					command,
					caret: () => clientRect?.() ?? null,
				})),
			),
			Mention.configure({
				HTMLAttributes: {
					class: "ui-mention",
				},
				renderText: ({ node }) => `@${node.attrs.label}`,
				suggestion: {
					char: "@",
					allow: ({ editor }) => latest.current.canMention && !inCode(editor),
					items: () => [],
					render: follow<{ id: string; label: string }>(
						({ query, command, clientRect }) => ({
							kind: "mention",
							query,
							command,
							caret: () => clientRect?.() ?? null,
						}),
					),
				},
			}),
		],
		autofocus: editing ? "end" : false,
		content: toContent(body, draft.people, (name) => {
			const emoji = custom.byName.get(name);
			return emoji && custom.workspaceId
				? { id: emoji.id, src: customEmojiSource(custom.workspaceId, emoji.id) }
				: null;
		}),
		editorProps: {
			attributes: {
				"aria-label": label,
				"aria-multiline": "true",
				"aria-autocomplete": "list",
				role: "textbox",
				class: cn(
					"ui-editor ui-rich block w-full overflow-y-auto overscroll-y-contain whitespace-pre-wrap outline-none [overflow-wrap:anywhere]",
					isPost
						? "h-(--composer-height) min-h-16 px-1 leading-relaxed sm:text-body"
						: "min-h-9 px-2 py-1.5 leading-[1.5] md:text-body",
					!isPost && (editing ? "max-h-[50dvh]" : "max-h-[min(12rem,25dvh)]"),
				),
			},
			handleKeyDown: (view, event) => {
				if (latest.current.menu || event.isComposing) return false;
				if (event.key === "Escape") {
					if (bar.current?.dismiss()) {
						event.stopPropagation();
						return true;
					}
					latest.current.onEscape?.();
					return false;
				}
				const command = event.metaKey || event.ctrlKey;
				if (event.key === "k" && command && bar.current?.link()) {
					event.stopPropagation();
					return true;
				}
				if (
					event.key === "Enter" &&
					(command ||
						(latest.current.sendOnEnter &&
							!event.shiftKey &&
							!view.state.selection.$from.parent.type.spec.code &&
							!window.matchMedia("(pointer: coarse)").matches))
				) {
					view.dom.closest("form")?.requestSubmit();
					return true;
				}
				return false;
			},
			clipboardTextParser: (text, _context, _plain, view) =>
				parsePastedText(text, view),
			handleDOMEvents: {
				paste: (view, event) => {
					const data = event.clipboardData;
					if (!data) return false;
					if (data.files.length && latest.current.addFiles) {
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
		onUpdate: ({ editor }) => {
			written.current = toBody(editor.getJSON());
			setBody(written.current);
		},
	});

	useEffect(() => {
		if (!editor || body === written.current) return;
		written.current = body;
		editor.commands.setContent(toContent(body), { emitUpdate: false });
	}, [editor, body]);

	useEffect(() => {
		editor?.setEditable(!send.isPending, false);
	}, [editor, send.isPending]);

	useEffect(() => {
		const dom = editor?.view.dom;
		if (!dom) return;
		const active = menu && options[index];
		if (menu) dom.setAttribute("aria-controls", listId);
		else dom.removeAttribute("aria-controls");
		if (active) dom.setAttribute("aria-activedescendant", `${listId}-${index}`);
		else dom.removeAttribute("aria-activedescendant");
	}, [editor, menu, options, index, listId]);

	function insert(content: string, length = content.length) {
		if (!editor || send.isPending) return;
		if (body.length + length > maxBodyLength) {
			toast.error("Your message can contain up to 20,000 characters.", {
				id: "message-length",
			});
			return;
		}
		editor.chain().focus().insertContent(content).run();
	}

	function insertEmoji(pick: EmojiPick) {
		if (!editor || send.isPending) return;
		if (pick.kind === "emoji") return insert(emojiText(pick.id));
		if (pick.kind !== "custom" || !custom.workspaceId) return;
		const length = pick.name.length + 2;
		if (body.length + length > maxBodyLength) return insert("", length);
		editor
			.chain()
			.focus()
			.insertContent({
				type: "customEmoji",
				attrs: {
					id: pick.id,
					name: pick.name,
					src: customEmojiSource(custom.workspaceId, pick.id),
				},
			})
			.run();
	}

	function openMenu(trigger: "@" | "/") {
		if (!editor) return;
		const { $from } = editor.state.selection;
		const before = $from.parent.textBetween(
			Math.max(0, $from.parentOffset - 1),
			$from.parentOffset,
			undefined,
			" ",
		);
		insert(before && !/\s/.test(before) ? ` ${trigger}` : trigger);
	}

	return (
		<>
			{editor && <FormatBar editor={editor} controls={bar} />}
			<EditorContent editor={editor} data-corner="top-left" data-editor="" />
			{menu && (
				<SuggestionMenu
					label={menuLabel}
					listId={listId}
					caret={menu.caret}
					field={field}
					options={options}
					index={index}
					setIndex={setIndex}
					choose={choose}
					empty={mentionStatus[candidates ? "success" : people.status]}
				/>
			)}
			{media && media.files.length > 0 && (
				<PendingFiles
					files={media.files}
					remove={media.removeFile}
					disabled={send.isPending}
					selected={media.preview}
					select={media.setPreview}
				/>
			)}
			{media && (
				<input
					hidden
					ref={upload}
					type="file"
					multiple
					aria-label="Choose files"
					disabled={send.isPending}
					onChange={(event) => {
						media.addFiles(event.currentTarget.files);
						event.currentTarget.value = "";
					}}
				/>
			)}
			<div className="ui-message-tools mt-0.5 flex shrink-0 flex-wrap items-center gap-1 text-muted-foreground">
				<fieldset
					data-corner="bottom-left"
					disabled={send.isPending}
					className="flex min-w-0 flex-wrap items-center sm:gap-0.5"
				>
					<Tool label="Add a block" action={() => openMenu("/")}>
						<PlusIcon className="size-[18px]" />
					</Tool>
					{media && (
						<Tool label="Attach files" action={() => upload.current?.click()}>
							<PaperclipIcon className="size-[18px]" />
						</Tool>
					)}
					<Tool label="Mention someone" action={() => openMenu("@")}>
						<AtIcon className="size-[18px]" />
					</Tool>
					<Picker
						label="Add emoji"
						icon={<SmileyIcon className="size-[18px]" />}
					>
						{(close) => (
							<EmojiPicker
								onPick={(pick) => {
									close();
									insertEmoji(pick);
								}}
							/>
						)}
					</Picker>
					{tools}
				</fieldset>
				<div
					data-corner="bottom-right"
					className="ml-auto flex items-center gap-1"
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
