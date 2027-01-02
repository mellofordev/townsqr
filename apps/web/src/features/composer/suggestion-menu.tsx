import { type ReactNode, type RefObject, useMemo } from "react";
import { Popover, PopoverContent } from "#/components/ui/popover.tsx";

export type SuggestionOption = {
	id: string;
	label: string;
	icon: ReactNode;
	hint?: string;
	detail?: ReactNode;
};

// The list that follows the caret for both `@` people and `/` blocks. Focus
// stays in the editor, which moves the selection with the arrow keys.
export function SuggestionMenu({
	label,
	listId,
	caret,
	field,
	options,
	index,
	setIndex,
	choose,
	empty,
}: {
	label: string;
	listId: string;
	caret: () => DOMRect | null;
	field: RefObject<HTMLElement | null>;
	options: SuggestionOption[];
	index: number;
	setIndex: (index: number) => void;
	choose: (index: number) => void;
	empty: string;
}) {
	const anchor = useMemo(
		() => ({
			getBoundingClientRect: () =>
				caret() ?? field.current?.getBoundingClientRect() ?? new DOMRect(),
			contextElement: field.current?.firstElementChild ?? undefined,
		}),
		[caret, field],
	);
	return (
		<Popover open>
			<PopoverContent
				anchor={anchor}
				side="bottom"
				align="start"
				initialFocus={false}
				finalFocus={false}
				className="max-h-[min(var(--available-height),18rem)] w-64 overflow-auto overscroll-contain p-1 text-sm"
			>
				<div role="listbox" id={listId} aria-label={label}>
					{options.map((option, i) => (
						<button
							key={option.id}
							type="button"
							role="option"
							tabIndex={-1}
							aria-selected={i === index}
							id={`${listId}-${i}`}
							className="flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left aria-selected:bg-foreground/[0.07] pointer-coarse:py-2.5 [&>svg]:size-[18px] [&>svg]:shrink-0 [&>svg]:text-muted-foreground"
							onPointerMove={() => setIndex(i)}
							onMouseDown={(event) => event.preventDefault()}
							onClick={() => choose(i)}
						>
							{option.icon}
							<span className="truncate">{option.label}</span>
							{option.detail && (
								<span className="ml-auto flex shrink-0 items-center gap-1 text-xs text-muted-foreground">
									{option.detail}
								</span>
							)}
							{option.hint && (
								<span
									aria-hidden="true"
									className="ml-auto font-mono text-xs text-muted-foreground/80"
								>
									{option.hint}
								</span>
							)}
						</button>
					))}
				</div>
				{!options.length && (
					<output className="px-2 py-1.5 text-muted-foreground">{empty}</output>
				)}
			</PopoverContent>
		</Popover>
	);
}
