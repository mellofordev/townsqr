import { useHydrated } from "@tanstack/react-router";
import { memo } from "react";
import { Avatar } from "#/components/avatar.tsx";
import { cn } from "#/lib/utils.ts";
import type { Contact, DirectHistory } from "#/types/direct-messages.ts";

// Typing a draft should not re-render every message in a long conversation.
export const MessageRows = memo(function MessageRows({
	messages,
	person,
}: {
	messages: DirectHistory["messages"];
	person: Contact;
}) {
	const self = person.memberId === null;
	// The server and browser may be in different time zones. Group by the
	// same calendar day on both sides until the local time zone is available.
	const hydrated = useHydrated();
	const dayOf = (date: Date) =>
		hydrated ? date.toDateString() : date.toISOString().slice(0, 10);
	const today = hydrated ? new Date().toDateString() : undefined;
	return messages.map((message, index) => {
		const previous = messages[index - 1];
		const next = messages[index + 1];
		const date = message.createdAt;
		const day = dayOf(date);
		const newDay = !previous || day !== dayOf(previous.createdAt);
		const lastInGroup =
			!next ||
			next.mine !== message.mine ||
			day !== dayOf(next.createdAt) ||
			next.createdAt.getTime() - date.getTime() > 5 * 60_000;
		const right = message.mine && !self;
		let heading = day;
		if (newDay && hydrated)
			heading =
				day === today
					? "Today"
					: date.toLocaleDateString(undefined, { dateStyle: "medium" });
		return (
			<div key={message.id}>
				{newDay && (
					<div className="my-5 flex items-center gap-4 text-xs font-medium text-muted-foreground before:h-px before:flex-1 before:bg-border after:h-px after:flex-1 after:bg-border">
						{heading}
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
						title={hydrated ? date.toLocaleString() : undefined}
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
							right && "pr-1 text-right",
							self && "pl-1",
							!right && !self && "pl-9",
						)}
					>
						{hydrated
							? date.toLocaleTimeString(undefined, {
									hour: "numeric",
									minute: "2-digit",
								})
							: date.toISOString().slice(11, 16)}
					</time>
				)}
			</div>
		);
	});
});
