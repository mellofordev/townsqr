import type { Contact } from "@townsqr/contract/direct-messages";
import { maxBodyLength } from "@townsqr/contract/model";
import type { Workspace } from "@townsqr/contract/workspace";
import { useCallback, useLayoutEffect, useRef, useState } from "react";
import { PoweredBy } from "#/components/agent-logo.tsx";
import { Avatar } from "#/components/avatar.tsx";
import { emojiText } from "#/components/emoji.tsx";
import { ArrowDownIcon, ArrowUpIcon, SmileyIcon } from "#/components/icons.tsx";
import { Button } from "#/components/ui/button.tsx";
import { ScrollArea } from "#/components/ui/scroll-area.tsx";
import { Textarea } from "#/components/ui/textarea.tsx";
import { useReadOnView } from "#/features/activity/use-activity.ts";
import { Picker } from "#/features/composer/editor-tools.tsx";
import { useDirectDraft } from "#/features/dm/use-direct-draft.ts";
import { useDirectHistory } from "#/features/dm/use-direct-history.ts";
import { type EmojiPick, EmojiPicker } from "#/features/emoji/emoji-picker.tsx";
import { usePresence } from "#/store/presence.ts";
import { MessageRows } from "./message-rows.tsx";

type ConversationProps = {
	workspace: Workspace;
	person: Contact;
};

function introduction(person: Contact) {
	if (person.agent) return <PoweredBy kind={person.agent.kind} />;
	return person.memberId === null
		? "Save notes and links here. Only you can see them."
		: "This conversation is private to the two of you.";
}

export function DirectConversation({ workspace, person }: ConversationProps) {
	const draft = useDirectDraft(workspace, person.memberId);
	useReadOnView(
		workspace,
		person.memberId ? { kind: "dm", peerId: person.memberId } : null,
	);
	return (
		<Chat
			key={person.memberId ?? "self"}
			workspace={workspace}
			person={person}
			draft={draft}
		/>
	);
}

function Chat({
	workspace,
	person,
	draft,
}: ConversationProps & { draft: ReturnType<typeof useDirectDraft> }) {
	const self = person.memberId === null;
	const { availability } = usePresence(person.memberId, person.status);
	const { history, earlier } = useDirectHistory(workspace, person.memberId);
	const messages = history.data?.messages ?? [];
	const before = history.data?.before ?? null;
	const newest = messages.at(-1);
	const log = useRef<HTMLDivElement>(null);
	const stickToEnd = useRef(true);
	const beforeLoad = useRef<number | null>(null);
	const [unseen, setUnseen] = useState(false);
	const field = useRef<HTMLTextAreaElement>(null);

	function insertEmoji(pick: EmojiPick) {
		if (pick.kind === "icon" || draft.pending) return;
		const text = pick.kind === "emoji" ? emojiText(pick.id) : `:${pick.name}:`;
		const input = field.current;
		const start = input?.selectionStart ?? draft.body.length;
		const end = input?.selectionEnd ?? draft.body.length;
		const next = draft.body.slice(0, start) + text + draft.body.slice(end);
		if (next.length > maxBodyLength) return;
		draft.edit(next);
		requestAnimationFrame(() => {
			input?.focus();
			input?.setSelectionRange(start + text.length, start + text.length);
		});
	}
	const placeholder = self ? "Message yourself" : `Message ${person.name}`;

	const scrollToLatest = useCallback(() => {
		const view = log.current;
		if (view) view.scrollTop = view.scrollHeight;
		stickToEnd.current = true;
		setUnseen(false);
	}, []);

	// The log also resizes when a mobile conversation opens, the keyboard
	// appears or a multiline draft grows.
	useLayoutEffect(() => {
		const view = log.current;
		if (!view) return;
		const observer = new ResizeObserver(() => {
			if (stickToEnd.current) view.scrollTop = view.scrollHeight;
		});
		observer.observe(view);
		return () => observer.disconnect();
	}, []);

	useLayoutEffect(() => {
		if (!newest?.id) return;
		if (stickToEnd.current || newest.mine) scrollToLatest();
		else setUnseen(true);
	}, [newest?.id, newest?.mine, scrollToLatest]);

	useLayoutEffect(() => {
		const view = log.current;
		if (!view || earlier.isPending || beforeLoad.current === null) return;
		view.scrollTop = view.scrollHeight - beforeLoad.current;
		beforeLoad.current = null;
	}, [earlier.isPending]);

	function renderHistory() {
		if (history.isPending)
			return (
				<p className="m-auto text-sm text-muted-foreground">
					Loading messages…
				</p>
			);
		if (history.isError)
			return (
				<Button
					className="m-auto"
					variant="outline"
					onClick={() => void history.refetch()}
				>
					Couldn’t load messages. Try again
				</Button>
			);
		if (messages.length === 0)
			return (
				<div className="m-auto flex max-w-full flex-col items-center gap-1 text-center">
					<Avatar
						name={person.name}
						image={person.image}
						agent={person.agent?.kind}
						className="mb-2 size-14 text-lg"
					/>
					<h2 className="max-w-full truncate text-lg font-semibold tracking-tight">
						{self ? "Yourself" : person.name}
					</h2>
					<p className="text-sm text-muted-foreground">
						{introduction(person)}
					</p>
					{person.agent && availability === "offline" && (
						<p className="mt-1 text-sm text-muted-foreground">
							{person.name} replies while {person.agent.owner.name}’s desktop
							app is open.
						</p>
					)}
				</div>
			);
		return (
			<>
				{before !== null && (
					<Button
						className="mx-auto mb-3 text-muted-foreground"
						variant="ghost"
						size="sm"
						loading={earlier.isPending}
						onClick={() => {
							const view = log.current;
							if (view) beforeLoad.current = view.scrollHeight - view.scrollTop;
							earlier.mutate(before);
						}}
					>
						Load earlier messages
					</Button>
				)}
				<MessageRows messages={messages} person={person} />
			</>
		);
	}

	return (
		<>
			<ScrollArea
				viewport={
					<div
						ref={log}
						role="log"
						aria-label={
							self ? "Your private notes" : `Conversation with ${person.name}`
						}
						className="[overflow-anchor:none]"
						onScroll={(event) => {
							const view = event.currentTarget;
							stickToEnd.current =
								view.scrollHeight - view.scrollTop - view.clientHeight < 64;
							if (stickToEnd.current) setUnseen(false);
						}}
					/>
				}
			>
				<div className="mx-auto flex min-h-full max-w-3xl flex-col justify-end px-4 pt-4 pb-5 sm:px-6">
					{renderHistory()}
				</div>
			</ScrollArea>
			<div className="relative mx-auto w-full max-w-3xl shrink-0 px-3 pb-4 sm:px-6 sm:pb-6">
				{unseen && (
					<Button
						className="absolute -top-11 left-1/2 -translate-x-1/2"
						variant="outline"
						size="sm"
						onClick={scrollToLatest}
					>
						<ArrowDownIcon /> New messages
					</Button>
				)}
				<form
					className="flex items-end gap-2 rounded-[26px] border border-input bg-(--field) p-2 pl-4 focus-within:border-foreground/25"
					onSubmit={(event) => {
						event.preventDefault();
						draft.submit();
					}}
				>
					<Textarea
						ref={field}
						aria-label={placeholder}
						placeholder={placeholder}
						rows={1}
						maxLength={maxBodyLength}
						value={draft.body}
						readOnly={draft.pending}
						className="field-sizing-content max-h-[min(30dvh,12rem)] flex-1 py-1.5 leading-5 sm:text-body sm:leading-5 pointer-coarse:py-2.5"
						onChange={(event) => draft.edit(event.target.value)}
						onKeyDown={(event) => {
							if (
								event.key !== "Enter" ||
								event.shiftKey ||
								event.nativeEvent.isComposing
							)
								return;
							event.preventDefault();
							event.currentTarget.form?.requestSubmit();
						}}
					/>
					<div className="text-muted-foreground">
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
					</div>
					<Button
						type="submit"
						size="icon"
						aria-label="Send message"
						loading={!!draft.pending}
						disabled={draft.pending || !draft.body.trim()}
						onMouseDown={(event) => event.preventDefault()}
					>
						<ArrowUpIcon weight="bold" className="size-[18px]" />
					</Button>
				</form>
			</div>
		</>
	);
}
