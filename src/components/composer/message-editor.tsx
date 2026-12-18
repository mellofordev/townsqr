import { Popover } from "@base-ui/react/popover";
import {
	AtIcon,
	CodeIcon,
	PaperclipIcon,
	SmileyIcon,
	TagIcon,
	TextAaIcon,
	TextBIcon,
	TextItalicIcon,
} from "@phosphor-icons/react";
import { useQuery } from "@tanstack/react-query";
import { type ReactNode, type RefObject, useId, useRef, useState } from "react";
import { toast } from "sonner";
import { Avatar } from "#/components/avatar.tsx";
import { Picker, TagForm, Tool } from "#/components/composer/editor-tools.tsx";
import { PendingFiles } from "#/components/media/attachments.tsx";
import { Button } from "#/components/ui/button.tsx";
import type { useComposer } from "#/hooks/use-composer.ts";
import { cn } from "#/lib/utils.ts";
import { mentionOptions } from "#/store/feed.ts";
import {
	includesMention,
	type Mention,
	maxBodyLength,
	maxMentions,
	reactions,
} from "#/types/model.ts";
import type { Channel } from "#/types/workspace.ts";

type Suggestion = { start: number; end: number; term: string };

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
	field: RefObject<HTMLTextAreaElement | null>;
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
	const term = suggestion?.term ?? "";
	const people = useQuery({
		...mentionOptions(workspace, channelId, term),
		enabled: !!suggestion && !!channelId,
	});
	const options = people.data ?? [];
	function suggest(text: string, end: number) {
		const term = text.slice(0, end).match(/(?:^|\s)@([^@\s]{0,128})$/u)?.[1];
		setIndex(0);
		setSuggestion(
			term !== undefined && channelId
				? { start: end - term.length - 1, end, term }
				: null,
		);
	}
	function insert(
		text: string,
		range?: { start: number; end: number },
		select = 0,
	) {
		const input = field.current;
		if (!input || send.isPending) return;
		const start = range?.start ?? input.selectionStart;
		const end = range?.end ?? input.selectionEnd;
		if (body.length + text.length - (end - start) > maxBodyLength) {
			toast.error("Your message can contain up to 20,000 characters.", {
				id: "message-length",
			});
			return;
		}
		input.focus({ preventScroll: true });
		input.setRangeText(text, start, end, "end");
		if (select)
			input.setSelectionRange(start + select, start + text.length - select);
		setBody(input.value);
		suggest(input.value, input.selectionEnd);
		return true;
	}
	function choose(person: Mention) {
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
		if (insert(`@${person.name} `, suggestion))
			draft.setPeople([...retained, person]);
	}
	function wrap(marker: string) {
		const input = field.current;
		if (input)
			insert(
				marker + body.slice(input.selectionStart, input.selectionEnd) + marker,
				undefined,
				marker.length,
			);
	}
	return (
		<>
			{format && (
				<div
					data-corner="top-left"
					className="flex items-center gap-0.5 text-muted-foreground"
				>
					<Tool label="Bold" action={() => wrap("**")}>
						<TextBIcon />
					</Tool>
					<Tool label="Italic" action={() => wrap("_")}>
						<TextItalicIcon />
					</Tool>
					<Tool label="Inline code" action={() => wrap("`")}>
						<CodeIcon />
					</Tool>
				</div>
			)}
			<textarea
				ref={field}
				data-corner="top-left"
				aria-label={label}
				placeholder={placeholder}
				aria-autocomplete="list"
				aria-controls={suggestion ? listId : undefined}
				aria-activedescendant={
					suggestion && options[index] ? `${listId}-${index}` : undefined
				}
				rows={1}
				readOnly={send.isPending}
				value={body}
				maxLength={maxBodyLength}
				className={cn(
					"block w-full min-w-0 resize-none overscroll-y-contain bg-transparent text-base outline-none placeholder:text-muted-foreground/70",
					isPost
						? "h-(--composer-height) min-h-16 px-1 leading-relaxed sm:text-body"
						: "min-h-9 max-h-[min(12rem,25dvh)] px-2 py-1.5 leading-[1.5] [field-sizing:content] md:text-body",
				)}
				onPaste={(event) => {
					if (event.clipboardData.files.length) {
						event.preventDefault();
						draft.addFiles(event.clipboardData.files);
						return;
					}
					const { selectionStart, selectionEnd } = event.currentTarget;
					if (
						body.length +
							event.clipboardData.getData("text/plain").length -
							(selectionEnd - selectionStart) >
						maxBodyLength
					) {
						event.preventDefault();
						toast.error(
							"The pasted text would take this message over 20,000 characters.",
							{ id: "message-length" },
						);
					}
				}}
				onChange={(event) => {
					const input = event.currentTarget;
					setBody(input.value);
					suggest(input.value, input.selectionStart);
				}}
				onBlur={() => setSuggestion(null)}
				onClick={() => setSuggestion(null)}
				onKeyDown={(event) => {
					if (event.nativeEvent.isComposing) return;
					if (suggestion) {
						if (event.key === "Escape") {
							event.preventDefault();
							event.stopPropagation();
							setSuggestion(null);
							return;
						}
						if (
							options.length &&
							(event.key === "ArrowDown" || event.key === "ArrowUp")
						) {
							event.preventDefault();
							const next =
								(index +
									(event.key === "ArrowDown" ? 1 : -1) +
									options.length) %
								options.length;
							setIndex(next);
							document
								.getElementById(`${listId}-${next}`)
								?.scrollIntoView({ block: "nearest" });
							return;
						}
						if (
							options[index] &&
							(event.key === "Tab" || event.key === "Enter")
						) {
							event.preventDefault();
							choose(options[index]);
							return;
						}
						if (["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key))
							setSuggestion(null);
					}
					if (event.key === "Escape") onEscape?.();
					if (!event.ctrlKey && !event.metaKey) return;
					if (event.key === "Enter") {
						event.preventDefault();
						setSuggestion(null);
						event.currentTarget.form?.requestSubmit();
					} else if (event.key === "b" || event.key === "i") {
						event.preventDefault();
						wrap(event.key === "b" ? "**" : "_");
					}
				}}
			/>
			{suggestion && (
				<Popover.Root open>
					<Popover.Portal>
						<Popover.Positioner
							anchor={field}
							side={isPost ? "bottom" : "top"}
							align="start"
							sideOffset={6}
							className="z-[60]"
						>
							<Popover.Popup
								initialFocus={false}
								finalFocus={false}
								className="max-h-[min(var(--available-height),15rem)] w-64 max-w-[90vw] overflow-auto rounded-xl bg-popover p-1 text-sm shadow-(--float)"
							>
								<div
									role="listbox"
									id={listId}
									aria-label="People in this channel"
								>
									{options.map((person, i) => (
										<button
											key={person.memberId}
											type="button"
											role="option"
											tabIndex={-1}
											aria-selected={i === index}
											id={`${listId}-${i}`}
											className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left aria-selected:bg-foreground/[0.07]"
											onPointerMove={() => setIndex(i)}
											onMouseDown={(e) => e.preventDefault()}
											onClick={() => choose(person)}
										>
											<Avatar
												name={person.name}
												image={person.image}
												className="size-6 text-xs"
											/>
											<span className="truncate">{person.name}</span>
										</button>
									))}
								</div>
								{!options.length && (
									<output className="px-2 py-1.5 text-muted-foreground">
										{people.isPending
											? "Looking up people…"
											: people.isError
												? "Couldn’t load people."
												: "No matching people"}
									</output>
								)}
							</Popover.Popup>
						</Popover.Positioner>
					</Popover.Portal>
				</Popover.Root>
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
					<Tool
						label="Mention someone"
						action={() =>
							insert(
								field.current?.selectionStart &&
									!/\s/.test(body.charAt(field.current.selectionStart - 1))
									? " @"
									: "@",
							)
						}
					>
						<AtIcon className="size-[18px]" />
					</Tool>
					<Picker label="Add tag" icon={<TagIcon className="size-[18px]" />}>
						{(close) => (
							<TagForm
								insert={(text) => {
									close();
									insert(text);
								}}
							/>
						)}
					</Picker>
					<Picker
						label="Add emoji"
						icon={<SmileyIcon className="size-[18px]" />}
					>
						{(close) => (
							<div className="grid grid-cols-6 gap-0.5">
								{[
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
								].map((emoji) => (
									<Button
										type="button"
										size="icon"
										variant="ghost"
										className="text-lg"
										key={emoji}
										onClick={() => {
											close();
											insert(emoji);
										}}
									>
										{emoji}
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
