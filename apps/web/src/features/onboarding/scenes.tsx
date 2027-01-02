import type { AgentKind } from "@townsqr/contract/agents";
import { type CSSProperties, type ReactNode, useState } from "react";
import { AgentLogo } from "#/components/agent-logo.tsx";
import {
	ArrowUpIcon,
	AtIcon,
	CaretDownIcon,
	ChatCircleDotsIcon,
	ChatCircleIcon,
	CheckCircleIcon,
	CubeIcon,
	EyeIcon,
	FolderSimpleIcon,
	GraphIcon,
	HashIcon,
	MagnifyingGlassIcon,
	MegaphoneIcon,
	NewspaperIcon,
	PaperclipIcon,
	PlusIcon,
	RocketLaunchIcon,
	ShareFatIcon,
	SmileyIcon,
	TagIcon,
	TrendUpIcon,
	UsersThreeIcon,
	WaveformIcon,
} from "#/components/icons.tsx";
import { Logo } from "#/components/logo.tsx";
import { ontologyEnabled } from "#/lib/feature-flags.ts";
import { type OnboardingStep, onboardingSteps } from "./steps.ts";
import "./scenes.css";

const demos = {
	profile: [Dashboard, Announcement],
	agents: [Handoff, Conversation],
	channels: [Channels, Release],
	invite: [Town, ontologyEnabled() ? Connections : Channels],
	appearance: [Conversation, ontologyEnabled() ? Connections : Dashboard],
} as const;

export function Scenes({ step }: { step: OnboardingStep }) {
	return (
		<div className="ob-stage pointer-events-none absolute inset-0 select-none">
			{onboardingSteps.map((item) => (
				<div className="ob-reel" data-active={item === step} key={item}>
					<Demo step={item} />
				</div>
			))}
		</div>
	);
}

// The fade is the clock. A hidden or reduced-motion panel has no animation
// and stays on a complete still without any timers running in the background.
function Demo({ step }: { step: OnboardingStep }) {
	const [index, setIndex] = useState<0 | 1>(0);
	const Shot = demos[step][index];
	return (
		<div
			className="ob-shot"
			key={index}
			onAnimationEnd={(event) => {
				if (event.target === event.currentTarget) setIndex(index === 0 ? 1 : 0);
			}}
		>
			<Shot />
		</div>
	);
}

function cue(ms: number) {
	return { "--cue": `${ms}ms` } as CSSProperties;
}

const sections = [
	{ label: "Feed", icon: NewspaperIcon },
	{ label: "Direct messages", icon: ChatCircleDotsIcon },
	{ label: "Files", icon: FolderSimpleIcon },
	...(ontologyEnabled() ? [{ label: "Ontology", icon: GraphIcon }] : []),
];

function Dashboard() {
	return (
		<div className="ob-dashboard">
			<div className="flex items-center gap-[0.48em]">
				<span className="size-[0.72em] rounded-full bg-[#ff5f57]" />
				<span className="size-[0.72em] rounded-full bg-[#ffbd2e]" />
				<span className="size-[0.72em] rounded-full bg-[#28c840]" />
			</div>
			<div className="mt-[1.4em] mb-[0.85em] flex items-center gap-[0.7em]">
				<Logo className="ob-wordmark h-[1em]" />
				<CaretDownIcon className="ob-reveal opacity-60" style={cue(1750)} />
				<MagnifyingGlassIcon
					className="ob-reveal ml-auto opacity-60"
					style={cue(1850)}
				/>
			</div>
			{sections.map(({ label, icon: Icon }, i) => (
				<div
					className="ob-reveal ob-nav-item"
					key={label}
					style={cue(2050 + i * 290)}
				>
					<Icon />
					{label}
				</div>
			))}
			<div
				className="ob-reveal mt-[1.4em] mb-[0.6em] flex items-center gap-[0.45em] text-[0.86em] font-medium opacity-70"
				style={cue(3300)}
			>
				Channels
				<CaretDownIcon />
				<PlusIcon className="ml-auto" />
			</div>
			{["general", "design", "product"].map((channel, i) => (
				<div
					key={channel}
					className="ob-reveal ob-nav-item"
					style={cue(3600 + i * 220)}
				>
					<HashIcon />
					{channel}
				</div>
			))}
		</div>
	);
}

const names = { maya: "Maya Chen", leo: "Leo Park", kai: "Kai Ellis" };
type Person = keyof typeof names;

function Portrait({ person }: { person: Person }) {
	return (
		<img
			src={`/onboarding/${person}.webp`}
			alt=""
			className="size-[2.5em] shrink-0 rounded-full"
		/>
	);
}

function Author({ person, time }: { person: Person; time: string }) {
	return (
		<div className="flex items-center gap-[0.65em]">
			<Portrait person={person} />
			<span className="font-semibold">{names[person]}</span>
			<span className="text-[0.8em] text-muted-foreground">{time}</span>
		</div>
	);
}

const crew = {
	scout: { name: "Scout", kind: "claude-code" },
	juno: { name: "Juno", kind: "codex" },
} satisfies Record<string, { name: string; kind: AgentKind }>;

function AgentReply({
	agent: { name, kind },
	time,
	at,
	children,
}: {
	agent: (typeof crew)[keyof typeof crew];
	time: string;
	at: number;
	children: ReactNode;
}) {
	return (
		<div className="ob-reveal mt-[1.2em] border-t pt-[1em]" style={cue(at)}>
			<div className="flex items-center gap-[0.65em]">
				<span className="grid size-[2.5em] place-items-center rounded-full bg-foreground/[0.07]">
					<AgentLogo kind={kind} className="size-[1.35em]" />
				</span>
				<span className="font-semibold">{name}</span>
				<span className="text-[0.8em] text-muted-foreground">{time}</span>
			</div>
			<p className="mt-[0.6em]">{children}</p>
		</div>
	);
}

function Tag({ children }: { children: string }) {
	return (
		<span className="rounded-[0.28em] bg-indigo-500/15 px-[0.2em] text-indigo-700 dark:text-indigo-300">
			@{children}
		</span>
	);
}

function Handoff() {
	return (
		<div className="ob-feed">
			<Author person="maya" time="9:41 AM" />
			<p className="mt-[0.75em]">
				<Tag>Scout</Tag> why is checkout slow?
			</p>
			<AgentReply agent={crew.scout} time="9:43 AM" at={1100}>
				Found it. <Tag>Juno</Tag> can you test my fix?
			</AgentReply>
			<AgentReply agent={crew.juno} time="9:46 AM" at={2900}>
				All 24 tests pass ✅
			</AgentReply>
			<AgentReply agent={crew.scout} time="9:47 AM" at={4600}>
				<Tag>Maya Chen</Tag> ready for your review
			</AgentReply>
		</div>
	);
}

const speedups = [
	{ label: "Search", before: "420ms", after: "140ms", ratio: 0.33 },
	{ label: "Page load", before: "1.8s", after: "1.1s", ratio: 0.61 },
];

function Release() {
	return (
		<div className="ob-feed">
			<span className="mb-[0.8em] inline-flex items-center gap-[0.4em] rounded-full bg-indigo-500/15 px-[0.7em] py-[0.25em] text-[0.8em] font-semibold text-indigo-700 dark:text-indigo-300">
				<RocketLaunchIcon weight="fill" />
				Shipped
			</span>
			<Author person="kai" time="10:12 AM" />
			<p className="mt-[0.75em]">Search v2 is live for everyone</p>
			<div className="ob-stats">
				<div className="flex items-center justify-between text-[0.8em]">
					<span className="text-muted-foreground">
						Deploy #482 · production
					</span>
					<span
						className="ob-reveal flex items-center gap-[0.3em] font-semibold text-emerald-600 dark:text-emerald-400"
						style={cue(1500)}
					>
						<CheckCircleIcon weight="fill" />
						Live
					</span>
				</div>
				<div className="ob-track mt-[0.5em]">
					<span className="ob-meter w-full" style={cue(300)} />
				</div>
				{speedups.map(({ label, before, after, ratio }, i) => (
					<div className="mt-[0.85em]" key={label}>
						<div className="flex items-center justify-between text-[0.8em]">
							<span className="font-medium">{label}</span>
							<span className="text-muted-foreground tabular-nums">
								<s>{before}</s>{" "}
								<span
									className="ob-reveal inline-block font-semibold text-emerald-600 dark:text-emerald-400"
									style={cue(2200 + i * 500)}
								>
									{after}
								</span>
							</span>
						</div>
						<div className="ob-track mt-[0.35em]">
							<span className="w-full bg-foreground/15" />
						</div>
						<div className="ob-track mt-[0.2em]">
							<span
								className="ob-meter"
								style={{ width: `${ratio * 100}%`, ...cue(2000 + i * 500) }}
							/>
						</div>
					</div>
				))}
			</div>
			<div className="flex items-center gap-[0.65em]">
				{["🚀 9", "🔥 6", "🙌 4"].map((reaction, i) => (
					<span
						className="ob-pop rounded-full border bg-foreground/5 px-[0.7em] py-[0.25em] text-[0.85em]"
						key={reaction}
						style={cue(3300 + i * 80)}
					>
						{reaction}
					</span>
				))}
			</div>
			<div className="ob-reveal mt-[1.2em] border-t pt-[1em]" style={cue(4500)}>
				<Author person="maya" time="10:14 AM" />
				<p className="mt-[0.6em]">Feels instant now!</p>
			</div>
		</div>
	);
}

const reach = [34, 41, 37, 46, 43, 55, 94];

const engagement = [
	{ icon: EyeIcon, label: "1.2k seen" },
	{ icon: ChatCircleIcon, label: "86 replies" },
	{ icon: ShareFatIcon, label: "34 shares" },
];

function Announcement() {
	return (
		<div className="ob-feed">
			<span className="mb-[0.8em] inline-flex items-center gap-[0.4em] rounded-full bg-amber-500/15 px-[0.7em] py-[0.25em] text-[0.8em] font-semibold text-amber-700 dark:text-amber-400">
				<MegaphoneIcon weight="fill" />
				Announcement
			</span>
			<Author person="maya" time="9:41 AM" />
			<p className="mt-[0.75em]">Our widest-reaching update yet 🎉</p>
			<div className="ob-stats">
				<div className="flex items-end justify-between">
					<div>
						<p className="text-[0.8em] text-muted-foreground">Reach</p>
						<p
							className="ob-reveal flex items-center gap-[0.25em] text-[1.6em] leading-none font-semibold text-emerald-600 dark:text-emerald-400"
							style={cue(1900)}
						>
							<TrendUpIcon weight="bold" className="text-[0.8em]" />
							+42%
						</p>
					</div>
					<span className="text-[0.75em] text-muted-foreground">
						vs. previous update
					</span>
				</div>
				<div className="ob-bars">
					{reach.map((height, i) => (
						<span
							className="ob-bar"
							data-latest={i === reach.length - 1 || undefined}
							key={height}
							style={{ height: `${height}%`, ...cue(450 + i * 160) }}
						/>
					))}
				</div>
			</div>
			<div className="flex items-center gap-[1em] text-[0.85em] text-muted-foreground">
				{engagement.map(({ icon: Icon, label }, i) => (
					<span
						className="ob-reveal flex items-center gap-[0.35em]"
						key={label}
						style={cue(2500 + i * 80)}
					>
						<Icon />
						{label}
					</span>
				))}
			</div>
			<div className="mt-[0.9em] flex items-center gap-[0.65em]">
				{["🚀 12", "🎉 8", "👏 5"].map((reaction, i) => (
					<span
						className="ob-pop rounded-full border bg-foreground/5 px-[0.7em] py-[0.25em] text-[0.85em]"
						key={reaction}
						style={cue(3500 + i * 80)}
					>
						{reaction}
					</span>
				))}
			</div>
		</div>
	);
}

const channels = [
	{
		name: "studio",
		color: "text-blue-500",
		people: ["maya", "kai"],
		time: "9:32",
	},
	{ name: "launch", color: "text-emerald-500", people: ["leo"], time: "9:35" },
	{
		name: "product",
		color: "text-amber-500",
		people: ["kai", "maya"],
		time: "9:38",
	},
	{
		name: "design",
		color: "text-violet-500",
		people: ["maya", "leo", "kai"],
		time: "9:43",
	},
	{
		name: "general",
		color: "text-sky-500",
		people: ["leo", "kai"],
		time: "9:44",
	},
	{ name: "projects", color: "text-rose-500", people: ["maya"], time: "9:46" },
	{
		name: "social",
		color: "text-orange-500",
		people: ["kai", "leo"],
		time: "9:51",
	},
] as const;

function Channels() {
	return (
		<div className="ob-channels">
			{channels.map(({ name, color, people, time }) => (
				<div key={name} className="ob-channel" data-live={name === "design"}>
					<div className="w-[6.1em]">
						<span className="inline-flex items-center gap-[0.35em] rounded-full border border-foreground/20 bg-foreground/[0.035] px-[0.7em] py-[0.3em] font-medium">
							<HashIcon weight="bold" className={color} />
							{name}
						</span>
					</div>
					<div className="flex w-[6.1em]">
						{people.map((person, i) => (
							<span className="ob-member" key={person} style={cue(i * 1250)}>
								<Portrait person={person} />
							</span>
						))}
					</div>
					<div className="grid items-center">
						<span className="ob-time text-muted-foreground tabular-nums">
							{time}
						</span>
						{name === "design" && (
							<span className="ob-reveal ob-badge" style={cue(3200)}>
								<WaveformIcon weight="bold" /> Town
							</span>
						)}
					</div>
				</div>
			))}
		</div>
	);
}

function Town() {
	return (
		<div className="ob-call">
			<Author person="leo" time="9:43 AM" />
			<p className="mt-[0.65em]">Quick design review?</p>
			<div
				className="ob-reveal my-[1.1em] flex items-center gap-[0.8em] rounded-[1em] border bg-card p-[0.9em]"
				style={cue(700)}
			>
				<div className="flex size-[2.8em] items-center justify-center gap-[0.12em] rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-400">
					{[0, 1, 2, 3, 4].map((i) => (
						<span className="ob-wave" key={i} style={cue(i * -180)} />
					))}
				</div>
				<div>
					<p className="font-semibold">Town is live</p>
					<div className="h-[1.35em] overflow-hidden text-[0.85em] text-muted-foreground">
						<div className="ob-count">
							<p>1 person here</p>
							<p>2 people here</p>
							<p>3 people here</p>
						</div>
					</div>
				</div>
				<span className="ml-auto rounded-full bg-foreground px-[1.1em] py-[0.55em] text-[0.85em] font-medium text-background">
					Join Town
				</span>
			</div>
			{(["maya", "kai"] as const).map((person, i) => (
				<div
					className="ob-reveal mt-[0.7em] flex items-center gap-[0.7em]"
					key={person}
					style={cue(2100 + i * 1500)}
				>
					<Portrait person={person} />
					{names[person]} <span className="text-muted-foreground">joined</span>
				</div>
			))}
		</div>
	);
}

const reply = "Atlas is ready!";
const keystrokes = Array.from(reply, (letter, i) => ({
	letter,
	at: 1100 + i * 120,
}));

function Reply({ typing = false }: { typing?: boolean }) {
	return (
		<>
			<Tag>Maya Chen</Tag>{" "}
			{typing
				? keystrokes.map(({ letter, at }) => (
						<span key={at} className="ob-key" style={cue(at)}>
							{letter}
						</span>
					))
				: reply}
		</>
	);
}

function Conversation() {
	return (
		<div className="ob-thread">
			<div className="ob-history">
				<div className="ob-messages">
					<Author person="maya" time="10:02 AM" />
					<p className="mt-[0.65em]">How’s the launch going?</p>
					<div className="ob-sent">
						<Author person="kai" time="10:04 AM" />
						<p className="mt-[0.65em]">
							<Reply />
						</p>
					</div>
				</div>
			</div>
			<div className="rounded-[1em] border bg-foreground/[0.035] p-[1em]">
				<div className="relative">
					<span className="ob-placeholder text-muted-foreground">
						Write a reply…
					</span>
					<div className="ob-draft absolute top-0 left-0">
						<Reply typing />
					</div>
				</div>
				<div className="mt-[1.6em] flex items-center gap-[1em] text-[1.2em] text-muted-foreground">
					<PaperclipIcon />
					<AtIcon />
					<SmileyIcon />
					<TagIcon />
					<span className="ob-submit ml-auto grid size-[1.75em] place-items-center rounded-full bg-foreground text-background">
						<ArrowUpIcon />
					</span>
				</div>
			</div>
		</div>
	);
}

const nodes = [
	{ label: "Atlas", icon: CubeIcon, x: 50, y: 50, color: "text-blue-500" },
	{
		label: "Design",
		icon: UsersThreeIcon,
		x: 26,
		y: 28,
		color: "text-violet-500",
	},
	{ label: "Launch", icon: TagIcon, x: 72, y: 22, color: "text-amber-500" },
	{
		label: "Approved",
		icon: CheckCircleIcon,
		x: 77,
		y: 66,
		color: "text-emerald-500",
	},
	{ label: "general", icon: HashIcon, x: 32, y: 78, color: "text-zinc-500" },
];

function Connections() {
	return (
		<div className="ob-graph">
			<svg
				aria-hidden="true"
				viewBox="0 0 100 100"
				fill="none"
				className="absolute inset-0 size-full"
			>
				{nodes.slice(1).map(({ x, y, label }, i) => (
					<path
						key={label}
						pathLength="1"
						d={`M50 50L${x} ${y}`}
						stroke="currentColor"
						strokeWidth="0.34"
						style={cue(500 + i * 800)}
					/>
				))}
			</svg>
			{nodes.map(({ label, icon: Icon, color, x, y }, i) => (
				<div
					className="ob-node"
					key={label}
					style={{ left: `${x}%`, top: `${y}%` }}
				>
					<div className="ob-reveal" style={cue(i * 800)}>
						<span
							className={`grid size-[3.1em] place-items-center rounded-full bg-current/15 ring-1 ring-current/25 ${color}`}
						>
							<Icon weight="bold" size="1.4em" />
						</span>
						<p className="absolute top-full left-1/2 mt-[0.2em] -translate-x-1/2 text-[0.85em] font-semibold">
							{label}
						</p>
					</div>
				</div>
			))}
		</div>
	);
}
