import type { AgentKind } from "@townsqr/contract/agents";
import { type CSSProperties, Fragment, type ReactNode, useState } from "react";
import { AgentLogo } from "#/components/agent-logo.tsx";
import {
	CheckIcon,
	CircleNotchIcon,
	CoffeeIcon,
	HashIcon,
	type Icon,
	MagnifyingGlassIcon,
	PauseIcon,
	PencilIcon,
	PlayIcon,
	TerminalIcon,
} from "#/components/icons.tsx";
import { cn } from "#/lib/utils.ts";
import "./demos.css";

// Seconds into a demo's loop.
const cue = (at: number) => ({ "--cue": `${at}s` }) as CSSProperties;

function In({
	at,
	className,
	children,
}: {
	at: number;
	className?: string;
	children?: ReactNode;
}) {
	return (
		<span className={cn("tour-in", className)} style={cue(at)}>
			{children}
		</span>
	);
}

// Shows one thing until a moment, then another in the same place.
function Swap({
	at,
	before,
	children,
}: {
	at: number;
	before: ReactNode;
	children: ReactNode;
}) {
	return (
		<span className="grid *:[grid-area:1/1]">
			<span className="tour-out tour-gone" style={cue(at)}>
				{before}
			</span>
			<In at={at + 0.2}>{children}</In>
		</span>
	);
}

function Words({ at, children }: { at: number; children: string }) {
	return children.split(" ").map((word, i) => (
		// biome-ignore lint/suspicious/noArrayIndexKey: fixed text
		<Fragment key={i}>
			<In at={at + i * 0.07}>
				{word.startsWith("@") ? (
					<span className="ui-mention">{word}</span>
				) : (
					word
				)}
			</In>{" "}
		</Fragment>
	));
}

const crew = {
	maya: { name: "Maya", kind: null },
	scout: { name: "Scout", kind: "claude-code" },
	juno: { name: "Juno", kind: "codex" },
} satisfies Record<string, { name: string; kind: AgentKind | null }>;
type Who = keyof typeof crew;

function Face({ who }: { who: Who }) {
	const { kind } = crew[who];
	return kind ? (
		<span className="grid size-[2.1em] shrink-0 place-items-center rounded-full bg-foreground/[0.07]">
			<AgentLogo kind={kind} className="size-[1.25em]" />
		</span>
	) : (
		<img
			src={`/onboarding/${who}.webp`}
			alt=""
			className="size-[2.1em] shrink-0 rounded-full"
		/>
	);
}

function Message({
	who,
	at = 0,
	status,
	children,
}: {
	who: Who;
	at?: number;
	status?: ReactNode;
	children: ReactNode;
}) {
	return (
		<div className="tour-in flex gap-[0.8em]" style={cue(at)}>
			<Face who={who} />
			<div className="min-w-0 flex-1">
				<div className="flex gap-[0.5em]">
					<span className="font-semibold">{crew[who].name}</span>
					<span className="text-muted-foreground">{status}</span>
				</div>
				{children}
			</div>
		</div>
	);
}

function Panel({ title, children }: { title: ReactNode; children: ReactNode }) {
	return (
		<div className="flex h-[20.5em] w-[28em] flex-col overflow-hidden rounded-[1.1em] bg-(--feed) leading-[1.5] text-foreground shadow-[0_0_0_1px_rgb(0_0_0/0.08),0_1.2em_3em_-0.6em_rgb(0_0_0/0.28)]">
			<div className="flex h-[3.2em] shrink-0 items-center gap-[0.35em] border-b px-[1.4em] font-semibold">
				{title}
			</div>
			<div className="flex flex-1 flex-col gap-[1.15em] px-[1.4em] pt-[1.3em]">
				{children}
			</div>
		</div>
	);
}

const working = (
	<span className="inline-flex items-center gap-[0.4em]">
		Working
		<CircleNotchIcon className="size-[0.9em] motion-safe:animate-spin" />
	</span>
);

const steps: { at: number; icon: Icon; text: string; code?: boolean }[] = [
	{ at: 2.1, icon: MagnifyingGlassIcon, text: "Searched for “checkout”" },
	{ at: 3.1, icon: PencilIcon, text: "checkout/tax.ts", code: true },
	{ at: 4.1, icon: TerminalIcon, text: "npm test", code: true },
];

function Task() {
	return (
		<Panel title="Checkout feels slow">
			<Message who="maya">Find out why checkout is slow, and fix it.</Message>
			<Message
				who="scout"
				at={1.1}
				status={
					<Swap at={5.4} before={working}>
						Worked for 2m 14s
					</Swap>
				}
			>
				<In
					at={1.9}
					className="my-[0.5em] grid gap-[0.45em] border-l pl-[0.9em] text-muted-foreground"
				>
					{steps.map(({ at, icon: StepIcon, text, code }) => (
						<In
							key={text}
							at={at}
							className="flex items-center gap-[0.6em] text-[0.93em]"
						>
							<StepIcon className="size-[1.1em] shrink-0" />
							<span className={cn(code && "font-mono text-[0.92em]")}>
								{text}
							</span>
						</In>
					))}
				</In>
				<Words at={5.8}>Fixed. Tax is now looked up once per cart.</Words>
			</Message>
		</Panel>
	);
}

function Together() {
	return (
		<Panel title="Checkout feels slow">
			<Message who="scout">
				<Words at={0.5}>The fix is ready. @Juno can you test it?</Words>
			</Message>
			<Message
				who="juno"
				at={2}
				status={
					<Swap at={4.2} before={working}>
						Worked for 48s
					</Swap>
				}
			>
				<In at={4.5} className="flex items-center gap-[0.45em]">
					<CheckIcon
						weight="bold"
						className="size-[1.1em] text-emerald-600 dark:text-emerald-400"
					/>
					All 24 tests pass.
				</In>
			</Message>
			<Message who="scout" at={5.8}>
				<Words at={6.1}>@Maya it’s tested and ready for your review.</Words>
			</Message>
		</Panel>
	);
}

function Knows() {
	return (
		<Panel title="Refund page">
			<Message who="maya">
				<span className="ui-mention">@Scout</span> what did we decide about
				refunds?
			</Message>
			<Message
				who="scout"
				at={1.1}
				status={
					<Swap at={3.4} before="Searching your channels…">
						Found in #product
					</Swap>
				}
			>
				<In
					at={3.7}
					className="my-[0.6em] block rounded-[0.7em] border px-[1em] py-[0.75em]"
				>
					<span className="flex items-center gap-[0.5em] text-muted-foreground">
						<img
							src="/onboarding/leo.webp"
							alt=""
							className="size-[1.5em] rounded-full"
						/>
						<span className="font-medium text-foreground">Leo</span>
						<span className="inline-flex items-center">
							<HashIcon className="size-[0.95em]" />
							product
						</span>
						12 December
					</span>
					<span className="mt-[0.3em] block">Full refunds within 30 days.</span>
				</In>
				<Words at={5}>A full refund within 30 days. I’ll use that.</Words>
			</Message>
		</Panel>
	);
}

const nightShift: {
	who: Who;
	title: string;
	project: string;
	done: number | null;
}[] = [
	{ who: "scout", title: "Speed up checkout", project: "shop", done: 3 },
	{ who: "juno", title: "Test on older phones", project: "shop", done: 5 },
	{
		who: "scout",
		title: "Write the release notes",
		project: "docs",
		done: null,
	},
];

function Away() {
	return (
		<Panel
			title={
				<>
					<CoffeeIcon className="size-[1.5em]" />
					Caffeine mode
					<span
						className="tour-switch ml-auto flex h-[1.5em] w-[2.6em] items-center rounded-full bg-emerald-500 p-[0.15em]"
						style={cue(1)}
					>
						<span
							className="tour-thumb size-[1.2em] translate-x-[1.1em] rounded-full bg-white shadow-sm"
							style={cue(1)}
						/>
					</span>
				</>
			}
		>
			<p className="text-muted-foreground">
				<Swap at={1.1} before="Your Mac can go to sleep.">
					Your Mac stays awake while you’re away.
				</Swap>
			</p>
			{nightShift.map(({ who, title, project, done }) => (
				<div key={title} className="flex items-center gap-[0.8em]">
					<Face who={who} />
					<span className="min-w-0 flex-1">
						<span className="block font-medium">{title}</span>
						<span className="block text-[0.9em] text-muted-foreground">
							{project}
						</span>
					</span>
					<span className="text-muted-foreground">
						{done ? (
							<Swap at={done} before={working}>
								<span className="flex items-center justify-end gap-[0.4em]">
									Done
									<CheckIcon
										weight="bold"
										className="size-[1.1em] text-emerald-600 dark:text-emerald-400"
									/>
								</span>
							</Swap>
						) : (
							working
						)}
					</span>
				</div>
			))}
		</Panel>
	);
}

// The crop keeps each painting's people beside the demo.
const demos = {
	task: { Demo: Task, seconds: 11, crop: "object-left" },
	together: { Demo: Together, seconds: 10.5, crop: "object-right" },
	knows: { Demo: Knows, seconds: 10, crop: "object-right" },
	away: { Demo: Away, seconds: 9, crop: "object-left" },
};
export type DemoName = keyof typeof demos;

// A painting with one working piece of the app on top.
export function Stage({ name, next }: { name: DemoName; next?: DemoName }) {
	const [round, setRound] = useState(0);
	const [paused, setPaused] = useState(false);
	const { Demo, seconds, crop } = demos[name];
	return (
		<div
			data-paused={paused || undefined}
			className="tour-stage relative aspect-[16/10] overflow-hidden max-sm:aspect-[6/5]"
		>
			<div
				aria-hidden="true"
				className="pointer-events-none absolute inset-0 select-none"
			>
				<img
					key={name}
					src={`/paintings/tour-${name}.webp`}
					alt=""
					width={1664}
					height={832}
					className={cn(
						"absolute inset-0 size-full object-cover transition-opacity duration-300 starting:opacity-0",
						crop,
					)}
				/>
				<div
					key={`${name}-${round}`}
					className="tour-demo grid h-full place-items-center"
					style={{ "--loop": `${seconds}s` } as CSSProperties}
					onAnimationEnd={(event) => {
						if (event.target === event.currentTarget) setRound(round + 1);
					}}
				>
					<Demo />
				</div>
			</div>
			{next && (
				<link rel="preload" as="image" href={`/paintings/tour-${next}.webp`} />
			)}
			<button
				type="button"
				aria-label={paused ? "Play the animation" : "Pause the animation"}
				onClick={() => setPaused(!paused)}
				className="absolute right-3.5 bottom-3.5 grid size-7 place-items-center rounded-full bg-black/25 text-white outline-none hover:bg-black/40 focus-visible:ring-2 focus-visible:ring-white motion-reduce:hidden pointer-coarse:size-9"
			>
				{paused ? (
					<PlayIcon weight="fill" className="size-3.5" />
				) : (
					<PauseIcon weight="fill" className="size-3.5" />
				)}
			</button>
		</div>
	);
}
