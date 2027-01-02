import { useQuery } from "@tanstack/react-query";
import { runStepsOptions } from "@townsqr/client/sessions";
import type {
	ActiveRun,
	RunStep,
	SessionMessage,
} from "@townsqr/contract/sessions";
import type { Workspace } from "@townsqr/contract/workspace";
import { useEffect, useState } from "react";
import { Avatar } from "#/components/avatar.tsx";
import {
	CaretRightIcon,
	ChatTextIcon,
	EyeIcon,
	GlobeIcon,
	type Icon,
	MagnifyingGlassIcon,
	PencilIcon,
	SparkleIcon,
	TerminalIcon,
} from "#/components/icons.tsx";
import { api } from "#/lib/api.ts";
import { cn } from "#/lib/utils.ts";
import { usePresence } from "#/store/presence.ts";
import type { Worker } from "./use-sessions.ts";

const icons: Record<RunStep["kind"], Icon> = {
	note: ChatTextIcon,
	command: TerminalIcon,
	edit: PencilIcon,
	read: EyeIcon,
	web: GlobeIcon,
	workspace: MagnifyingGlassIcon,
	tool: SparkleIcon,
};

export function duration(ms: number) {
	const seconds = Math.max(0, Math.round(ms / 1000));
	if (seconds < 60) return `${seconds}s`;
	const minutes = Math.floor(seconds / 60);
	if (minutes < 60) return `${minutes}m ${seconds % 60}s`;
	return `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
}

function Steps({ steps }: { steps: readonly RunStep[] }) {
	return (
		<ol className="grid grid-cols-1 gap-1 border-l pl-3 text-sm text-muted-foreground">
			{steps.map(({ kind, text }, index) => {
				const StepIcon = icons[kind];
				return (
					<li
						// biome-ignore lint/suspicious/noArrayIndexKey: steps are only ever added
						key={index}
						className="flex min-w-0 gap-2"
					>
						{kind !== "note" && (
							<StepIcon className="mt-[3px] size-3.5 shrink-0" />
						)}
						<span
							title={text}
							className={cn(
								"min-w-0",
								kind === "note"
									? "py-1 text-foreground/80 whitespace-pre-wrap [overflow-wrap:anywhere]"
									: "truncate",
								(kind === "command" || kind === "edit" || kind === "read") &&
									"font-mono text-xs leading-5",
							)}
						>
							{text}
						</span>
					</li>
				);
			})}
		</ol>
	);
}

const shownSteps = 6;

function Elapsed({ since }: { since: number }) {
	const [now, setNow] = useState(() => Date.now());
	useEffect(() => {
		const timer = setInterval(() => setNow(Date.now()), 1000);
		return () => clearInterval(timer);
	}, []);
	return <span className="tabular-nums">{duration(now - since)}</span>;
}

function waitingText(online: boolean, first: boolean) {
	if (!online) return "Starts when TownSqr is open on your computer";
	return first ? "Starting…" : "Up next";
}

// An agent at work, or waiting for its turn.
export function RunningWork({
	run,
	agent,
	first,
}: {
	run: ActiveRun;
	agent?: Worker;
	first: boolean;
}) {
	const [all, setAll] = useState(false);
	const { availability } = usePresence(run.agentId);
	const name = agent?.name ?? "Agent";
	const hidden = all ? 0 : Math.max(0, run.steps.length - shownSteps);
	return (
		<article aria-label={`${name} is working`} className="flex gap-3">
			<Avatar
				name={name}
				image={agent?.image}
				agent={agent?.agent.kind}
				className="size-8 text-[11px]"
			/>
			<div className="min-w-0 flex-1">
				<p className="flex min-h-8 items-center gap-1.5 text-md">
					<span className="truncate font-semibold tracking-[-0.01em]">
						{name}
					</span>
					<span className="truncate text-muted-foreground">
						{run.startedAt ? (
							<>
								<span className="motion-safe:animate-pulse">Working</span>{" "}
								<Elapsed since={run.startedAt} />
							</>
						) : (
							waitingText(availability !== "offline", first)
						)}
					</span>
				</p>
				{run.steps.length > 0 && (
					<div className="mt-0.5">
						{hidden > 0 && (
							<button
								type="button"
								onClick={() => setAll(true)}
								className="mb-1 rounded-sm text-sm text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50"
							>
								Show {hidden} earlier {hidden === 1 ? "step" : "steps"}
							</button>
						)}
						<Steps steps={run.steps.slice(hidden)} />
					</div>
				)}
			</div>
		</article>
	);
}

// What an agent did before it replied.
export function FinishedWork({
	workspace,
	work,
}: {
	workspace: Workspace;
	work: NonNullable<SessionMessage["work"]>;
}) {
	const [open, setOpen] = useState(false);
	const steps = useQuery({
		...runStepsOptions(api, workspace, work.runId),
		enabled: open,
	});
	const label = `Worked for ${duration(work.duration)}`;
	if (!work.steps)
		return <p className="mb-1 text-sm text-muted-foreground">{label}</p>;
	return (
		<div className="mb-1.5">
			<button
				type="button"
				aria-expanded={open}
				onClick={() => setOpen(!open)}
				className="flex items-center gap-1 rounded-sm text-sm text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50"
			>
				{label} · {work.steps} {work.steps === 1 ? "step" : "steps"}
				<CaretRightIcon
					className={cn(
						"size-3 transition-transform duration-150",
						open && "rotate-90",
					)}
				/>
			</button>
			{open && (
				<div className="mt-1.5">
					{steps.isPending && (
						<p className="text-sm text-muted-foreground">Loading…</p>
					)}
					{steps.isError && (
						<button
							type="button"
							className="text-sm underline"
							onClick={() => void steps.refetch()}
						>
							Couldn’t load the steps. Try again
						</button>
					)}
					{steps.data && <Steps steps={steps.data} />}
				</div>
			)}
		</div>
	);
}
