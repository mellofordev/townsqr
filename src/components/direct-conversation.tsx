import { ArrowDownIcon, ArrowUpIcon } from "@phosphor-icons/react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { memo, useCallback, useLayoutEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Avatar } from "#/components/avatar.tsx";
import { Button } from "#/components/ui/button.tsx";
import {
	getDirectMessages,
	sendDirectMessage,
} from "#/functions/direct-messages.ts";
import { cn } from "#/lib/utils.ts";
import { directMessageOptions } from "#/store/direct-messages.ts";
import { refreshDirectMessages } from "#/store/query-keys.ts";
import type {
	Contact,
	DirectHistory,
	DirectMessageInput,
} from "#/types/direct-messages.ts";
import { maxBodyLength } from "#/types/model.ts";
import type { Workspace } from "#/types/workspace.ts";

type Draft = {
	body: string;
	pending?: boolean;
	retryId?: string;
};

// Keep unsent text in memory for the lifetime of this workspace's inbox.
// An acknowledgement always clears the original draft, even after navigation.
function useDirectDraft(workspace: Workspace, peerId: string | null) {
	const client = useQueryClient();
	const [drafts, setDrafts] = useState(new Map<string | null, Draft>());
	function update(peerId: string | null, draft: Draft) {
		setDrafts((current) => new Map(current).set(peerId, draft));
	}
	const send = useMutation({
		gcTime: 0,
		mutationFn: (message: Omit<DirectMessageInput, "organizationId">) =>
			sendDirectMessage({ data: { organizationId: workspace.id, ...message } }),
		onSuccess: (_, { peerId }) => {
			update(peerId, { body: "" });
			toast.dismiss(`send-dm-${peerId}`);
			void refreshDirectMessages(client, workspace.user.id, workspace.id);
		},
		onError: (_, { peerId, body, clientId }) => {
			update(peerId, { body, retryId: clientId });
			toast.error("Couldn’t send. Try sending again.", {
				id: `send-dm-${peerId}`,
			});
		},
	});
	const { body, pending, retryId } = drafts.get(peerId) ?? { body: "" };
	return {
		body,
		pending,
		edit: (text: string) => update(peerId, { body: text }),
		submit() {
			if (pending || !body.trim()) return;
			update(peerId, { body, pending: true });
			send.mutate({ peerId, body, clientId: retryId ?? crypto.randomUUID() });
		},
	};
}

type ConversationProps = {
	workspace: Workspace;
	person: Contact;
};

export function DirectConversation({ workspace, person }: ConversationProps) {
	const draft = useDirectDraft(workspace, person.memberId);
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
	const client = useQueryClient();
	const options = directMessageOptions(workspace, person.memberId);
	const history = useQuery(options);
	const messages = history.data?.messages ?? [];
	const before = history.data?.before;
	const earlier = useMutation({
		gcTime: 0,
		onError: () => {
			toast.error("Could not load earlier messages. Try again.", {
				id: "earlier-messages",
			});
		},
		mutationFn: (cursor: number) =>
			getDirectMessages({
				data: {
					organizationId: workspace.id,
					peerId: person.memberId,
					before: cursor,
				},
			}),
		onSuccess(page, cursor) {
			// An incoming message or a reconnection can race the older page.
			client.setQueryData(options.queryKey, (current) => {
				if (!current || current.before !== cursor) return current;
				return {
					before: page.before,
					messages: [...page.messages, ...current.messages],
				};
			});
		},
	});
	const newest = messages.at(-1);
	const log = useRef<HTMLDivElement>(null);
	const stickToEnd = useRef(true);
	const beforeLoad = useRef<number | null>(null);
	const [unseen, setUnseen] = useState(false);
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

	return (
		<>
			<div
				ref={log}
				role="log"
				aria-label={
					self ? "Your private notes" : `Conversation with ${person.name}`
				}
				className="ui-scroller min-h-0 flex-1 overflow-y-auto overscroll-contain [overflow-anchor:none]"
				onScroll={(event) => {
					const view = event.currentTarget;
					stickToEnd.current =
						view.scrollHeight - view.scrollTop - view.clientHeight < 64;
					if (stickToEnd.current) setUnseen(false);
				}}
			>
				<div className="mx-auto flex min-h-full max-w-3xl flex-col justify-end px-4 pt-4 pb-5 sm:px-6">
					{history.isPending ? (
						<p className="m-auto text-sm text-muted-foreground">
							Loading messages…
						</p>
					) : history.isError ? (
						<Button
							className="m-auto"
							variant="outline"
							onClick={() => void history.refetch()}
						>
							Couldn’t load messages. Try again
						</Button>
					) : messages.length === 0 ? (
						<div className="m-auto flex max-w-full flex-col items-center gap-1 text-center">
							<Avatar
								name={person.name}
								image={person.image}
								className="mb-2 size-14 text-lg"
							/>
							<h2 className="max-w-full truncate text-lg font-semibold tracking-tight">
								{self ? "Yourself" : person.name}
							</h2>
							<p className="text-sm text-muted-foreground">
								{self
									? "Save notes and links here. Only you can see them."
									: "This conversation is private to the two of you."}
							</p>
						</div>
					) : (
						<>
							{before !== undefined && (
								<Button
									className="mx-auto mb-3 text-muted-foreground"
									variant="ghost"
									size="sm"
									loading={earlier.isPending}
									onClick={() => {
										const view = log.current;
										if (view)
											beforeLoad.current = view.scrollHeight - view.scrollTop;
										earlier.mutate(before);
									}}
								>
									Load earlier messages
								</Button>
							)}
							<MessageRows messages={messages} person={person} />
						</>
					)}
				</div>
			</div>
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
					<textarea
						aria-label={placeholder}
						placeholder={placeholder}
						rows={1}
						maxLength={maxBodyLength}
						value={draft.body}
						readOnly={draft.pending}
						className="field-sizing-content max-h-[min(30dvh,12rem)] min-w-0 flex-1 resize-none bg-transparent py-1.5 text-base leading-5 outline-none placeholder:text-muted-foreground sm:text-body sm:leading-5 pointer-coarse:py-2.5"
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

// Typing a draft should not re-render every message in a long conversation.
const MessageRows = memo(function MessageRows({
	messages,
	person,
}: {
	messages: DirectHistory["messages"];
	person: Contact;
}) {
	const self = person.memberId === null;
	const today = new Date().toDateString();
	return messages.map((message, index) => {
		const previous = messages[index - 1];
		const next = messages[index + 1];
		const date = message.createdAt;
		const day = date.toDateString();
		const newDay = day !== previous?.createdAt.toDateString();
		const lastInGroup =
			!next ||
			next.mine !== message.mine ||
			day !== next.createdAt.toDateString() ||
			next.createdAt.getTime() - date.getTime() > 5 * 60_000;
		const right = message.mine && !self;
		return (
			<div key={message.id}>
				{newDay && (
					<div className="my-5 flex items-center gap-4 text-xs font-medium text-muted-foreground before:h-px before:flex-1 before:bg-border after:h-px after:flex-1 after:bg-border">
						{day === today
							? "Today"
							: date.toLocaleDateString(undefined, {
									dateStyle: "medium",
								})}
					</div>
				)}
				<div
					className={cn("mt-1 flex items-end gap-2", right && "justify-end")}
				>
					{!message.mine &&
						(lastInGroup ? (
							<Avatar name={person.name} image={person.image} small />
						) : (
							<span className="w-6" />
						))}
					<p
						title={date.toLocaleString()}
						className={cn(
							"max-w-[82%] rounded-[18px] px-3.5 py-2 text-body leading-[1.45] whitespace-pre-wrap [overflow-wrap:anywhere] sm:max-w-[75%]",
							right
								? "bg-primary text-primary-foreground dark:bg-neutral-700 dark:text-foreground"
								: "bg-muted",
							lastInGroup && (right ? "rounded-br-md" : "rounded-bl-md"),
						)}
					>
						<span className="sr-only">
							{message.mine ? "You" : person.name}{" "}
						</span>
						{message.body}
					</p>
				</div>
				{lastInGroup && (
					<time
						dateTime={date.toISOString()}
						className={cn(
							"mt-1 block text-[11px] text-muted-foreground",
							next && "mb-3",
							right ? "pr-1 text-right" : self ? "pl-1" : "pl-9",
						)}
					>
						{date.toLocaleTimeString(undefined, {
							hour: "numeric",
							minute: "2-digit",
						})}
					</time>
				)}
			</div>
		);
	});
});
