import type { Mention, MentionCandidate } from "@townsqr/contract/posts";
import type { RefObject } from "react";
import { Avatar } from "#/components/avatar.tsx";
import { Popover, PopoverContent } from "#/components/ui/popover.tsx";

const mentionStatus = {
	pending: "Looking up people…",
	error: "Couldn’t load people.",
	success: "No matching people",
};

export function MentionList({
	field,
	isPost,
	listId,
	options,
	index,
	setIndex,
	choose,
	status,
}: {
	field: RefObject<HTMLTextAreaElement | null>;
	isPost: boolean;
	listId: string;
	options: MentionCandidate[];
	index: number;
	setIndex: (index: number) => void;
	choose: (person: Mention) => void;
	status: keyof typeof mentionStatus;
}) {
	return (
		<Popover open>
			<PopoverContent
				anchor={field}
				side={isPost ? "bottom" : "top"}
				align="start"
				initialFocus={false}
				finalFocus={false}
				className="max-h-[min(var(--available-height),15rem)] w-64 overflow-auto p-1 text-sm"
			>
				<div role="listbox" id={listId} aria-label="People in this channel">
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
						{mentionStatus[status]}
					</output>
				)}
			</PopoverContent>
		</Popover>
	);
}
