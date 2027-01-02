import type { Workspace } from "@townsqr/contract/workspace";
import { type RefObject, useRef, useState } from "react";
import { Button } from "#/components/ui/button.tsx";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogTitle,
} from "#/components/ui/dialog.tsx";
import { useWorkers } from "#/features/sessions/use-sessions.ts";
import { type DemoName, Stage } from "./demos.tsx";
import { currentNeed, details, OfferAction } from "./offer.tsx";

const features: { demo: DemoName; title: string; text: string }[] = [
	{
		demo: "task",
		title: "Hand over real work",
		text: "Claude Code and Codex work on your computer, in the project you pick.",
	},
	{
		demo: "together",
		title: "Let them work together",
		text: "Tag another agent, or let yours ask each other.",
	},
	{
		demo: "knows",
		title: "They know what your team decided",
		text: "Your agents can search every channel you can read.",
	},
	{
		demo: "away",
		title: "Keep them going while you’re away",
		text: "Caffeine mode keeps your Mac awake. Stop any work from any device.",
	},
];

type Props = {
	workspace: Workspace;
	open: boolean;
	onOpenChange: (open: boolean) => void;
};

// Shows what agents can do, and the one step that is missing to use them.
export function UpsellDialog({ workspace, open, onOpenChange }: Props) {
	const footer = useRef<HTMLDivElement>(null);
	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<DialogContent
				initialFocus={() => footer.current?.querySelector("[data-main]")}
				overlayClassName="bg-background/40 supports-backdrop-filter:backdrop-blur-md dark:bg-black/50"
				className="gap-0 overflow-x-hidden p-0 sm:max-w-[min(36rem,calc((100dvh-14rem)*1.6))]"
				closeClassName="z-10 bg-black/25 text-white hover:bg-black/40 hover:text-white"
			>
				<Tour
					workspace={workspace}
					footer={footer}
					close={() => onOpenChange(false)}
				/>
			</DialogContent>
		</Dialog>
	);
}

function Tour({
	workspace,
	footer,
	close,
}: {
	workspace: Workspace;
	footer: RefObject<HTMLDivElement | null>;
	close: () => void;
}) {
	const [index, setIndex] = useState(0);
	const { agents } = useWorkers(workspace);
	const need = currentNeed();
	const feature = features[index] ?? features[0];
	if (!feature) return null;
	const last = index === features.length - 1;
	const go = (to: number) =>
		setIndex(Math.min(Math.max(to, 0), features.length - 1));

	function renderAction() {
		if (need === "setup" && agents.length)
			return (
				<Button size="lg" data-main onClick={close}>
					Start working
				</Button>
			);
		if (need === "update")
			return (
				<Button size="lg" data-main onClick={close}>
					Got it
				</Button>
			);
		return <OfferAction workspace={workspace} onLeave={close} />;
	}

	return (
		// biome-ignore lint/a11y/noStaticElementInteractions: a shortcut for the buttons inside
		<div
			onKeyDown={(event) => {
				if (event.key === "ArrowRight") go(index + 1);
				if (event.key === "ArrowLeft") go(index - 1);
			}}
		>
			<Stage
				key={feature.demo}
				name={feature.demo}
				next={features[index + 1]?.demo}
			/>
			<div
				ref={footer}
				className="px-6 pt-5 pb-6 text-center sm:px-8 sm:pt-6 sm:pb-8"
			>
				<div aria-live="polite">
					<DialogTitle className="text-xl leading-7 tracking-[-0.02em] text-balance">
						{feature.title}
					</DialogTitle>
					<DialogDescription className="mt-1 text-pretty">
						{need === "update" ? details.update : feature.text}
					</DialogDescription>
				</div>
				<div className="mt-5 flex justify-center gap-2 *:min-w-28">
					{!last && (
						<Button
							size="lg"
							variant={need === "setup" ? "default" : "outline"}
							data-main={need === "setup" || undefined}
							onClick={() => go(index + 1)}
						>
							Next
						</Button>
					)}
					{(last || need !== "setup") && renderAction()}
				</div>
			</div>
		</div>
	);
}
