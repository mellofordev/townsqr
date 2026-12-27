import {
	type ComponentProps,
	type ReactNode,
	type RefObject,
	useLayoutEffect,
	useRef,
	useState,
} from "react";
import {
	ArrowsInSimpleIcon,
	ArrowsOutSimpleIcon,
	XIcon,
} from "#/components/icons.tsx";
import { Button } from "#/components/ui/button.tsx";
import { Dialog, DialogContent, DialogTitle } from "#/components/ui/dialog.tsx";
import {
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from "#/components/ui/tooltip.tsx";
import { prepareResize } from "#/features/composer/dialog-resize.ts";
import { isKeyboardInput } from "#/hooks/use-keyboard-input.ts";

// The window that posts are written and edited in.
export function ComposerDialog({
	title,
	destination,
	field,
	open,
	modal = true,
	locked,
	keepOpen = false,
	onOpenChange,
	onClosed,
	onSubmit,
	formProps,
	children,
}: {
	title: string;
	destination: ReactNode;
	field: RefObject<HTMLElement | null>;
	open: boolean;
	modal?: boolean;
	locked: boolean;
	keepOpen?: boolean;
	onOpenChange: (open: boolean) => void;
	onClosed: () => void;
	onSubmit: () => void;
	formProps?: ComponentProps<"form">;
	children: ReactNode;
}) {
	const dialog = useRef<HTMLDivElement>(null);
	const [expanded, setExpanded] = useState(false);

	function toggleSize() {
		const popup = dialog.current;
		if (
			popup &&
			!isKeyboardInput() &&
			window.matchMedia?.("(prefers-reduced-motion: no-preference)").matches
		) {
			// Reversing an active transition only needs to change the destination.
			if (!popup.dataset.resizing) prepareResize(popup, expanded);
		} else if (popup) {
			delete popup.dataset.resizing;
		}
		setExpanded(!expanded);
	}

	useLayoutEffect(() => {
		const popup = dialog.current;
		if (!popup?.dataset.resizing) return;
		const resize = popup
			.querySelector(".ui-composer-frame")
			?.getAnimations()[0];
		function finish() {
			// A reversal cancels the previous transition and takes over cleanup.
			if (popup?.hasAttribute("data-expanded") === expanded)
				delete popup.dataset.resizing;
		}
		if (resize) void resize.finished.then(finish, finish);
		else finish();
	}, [expanded]);

	const expandLabel = expanded ? "Restore size" : "Expand composer";
	return (
		<Dialog
			open={open}
			modal={modal}
			onOpenChange={(next, details) => {
				if (locked || (!next && keepOpen)) details.cancel();
				else onOpenChange(next);
			}}
			onOpenChangeComplete={(next) => {
				if (next) return;
				setExpanded(false);
				onClosed();
			}}
		>
			<DialogContent
				initialFocus={field}
				showCloseButton={false}
				ref={dialog}
				data-expanded={expanded ? "" : undefined}
				className="ui-composer top-(--composer-top) max-h-(--composer-limit) translate-y-0 gap-0 p-0 sm:max-w-[min(var(--composer-width),100%-2rem)] data-resizing:overflow-visible data-resizing:bg-transparent data-resizing:shadow-none"
			>
				<div className="ui-composer-frame pointer-events-none absolute inset-0 -z-10 origin-top rounded-[inherit] bg-popover shadow-(--float)" />
				<form
					{...formProps}
					className="flex max-h-[inherit] min-w-0 flex-col gap-3 p-3 sm:p-4"
					onSubmit={(event) => {
						event.preventDefault();
						onSubmit();
					}}
				>
					<div className="flex min-w-0 items-center gap-1">
						<DialogTitle
							data-corner="top-left"
							className="mr-1.5 shrink-0 pl-1 text-md"
						>
							{title}
						</DialogTitle>
						<div data-corner="top-left" className="flex min-w-0 flex-1">
							{destination}
						</div>
						<Tooltip>
							<TooltipTrigger
								render={
									<Button
										type="button"
										data-corner="top-right"
										aria-label={expandLabel}
										size="icon-sm"
										variant="ghost"
										onClick={toggleSize}
									/>
								}
							>
								<span className="ui-composer-icon grid" aria-hidden="true">
									<ArrowsOutSimpleIcon
										className={expanded ? "opacity-0" : undefined}
									/>
									<ArrowsInSimpleIcon
										className={expanded ? undefined : "opacity-0"}
									/>
								</span>
							</TooltipTrigger>
							<TooltipContent>{expandLabel}</TooltipContent>
						</Tooltip>
						<Button
							type="button"
							data-corner="top-right"
							aria-label="Close"
							variant="ghost"
							size="icon-sm"
							disabled={locked}
							onClick={() => onOpenChange(false)}
						>
							<XIcon />
						</Button>
					</div>
					{children}
				</form>
			</DialogContent>
		</Dialog>
	);
}

export function DestinationLabel({ children }: { children: ReactNode }) {
	return (
		<span className="flex h-7 min-w-0 items-center gap-1.5 rounded-full bg-muted px-3 text-sm font-medium">
			{children}
		</span>
	);
}
