import {
	ArrowUpIcon,
	AtIcon,
	CaretDownIcon,
	ChatCircleDotsIcon,
	ChatCircleIcon,
	CheckCircleIcon,
	CubeIcon,
	FolderSimpleIcon,
	GraphIcon,
	HashIcon,
	LightningIcon,
	MagnifyingGlassIcon,
	NewspaperIcon,
	PaperclipIcon,
	PlanetIcon,
	PlusIcon,
	SmileyIcon,
	SparkleIcon,
	TagIcon,
	UsersThreeIcon,
	WaveformIcon,
} from "@phosphor-icons/react";
import { type CSSProperties, useState } from "react";
import { Logo } from "#/components/logo.tsx";
import { ontologyEnabled } from "#/lib/feature-flags.ts";
import { type OnboardingStep, onboardingSteps } from "./steps.ts";
import "./scenes.css";

const demos = {
	profile: [Dashboard, Feed],
	channels: [Channels, Feed],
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
				<Logo className="ob-reveal size-[1.5em]" />
				<span className="ob-wordmark text-[1.15em] font-semibold">TownSqr</span>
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
			src={`/onboarding/${person}.svg`}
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

function Feed() {
	return (
		<div className="ob-feed">
			<Author person="maya" time="9:41 AM" />
			<p className="mt-[0.75em]">First pass at the Atlas icons</p>
			<div className="ob-icon-sheet">
				<CubeIcon
					className="ob-reveal text-blue-500"
					weight="duotone"
					style={cue(560)}
				/>
				<SparkleIcon
					className="ob-reveal text-amber-500"
					weight="duotone"
					style={cue(850)}
				/>
				<PlanetIcon
					className="ob-reveal text-violet-500"
					weight="duotone"
					style={cue(1140)}
				/>
				<LightningIcon
					className="ob-reveal text-emerald-500"
					weight="duotone"
					style={cue(1430)}
				/>
			</div>
			<div className="flex items-center gap-[0.65em] text-muted-foreground">
				<ChatCircleIcon />
				<SmileyIcon />
				{["❤️ 3", "🎉 2", "👏 1"].map((reaction, i) => (
					<span
						className="ob-reveal rounded-full border bg-foreground/5 px-[0.7em] py-[0.25em] text-[0.85em]"
						key={reaction}
						style={cue(2100 + i * 460)}
					>
						{reaction}
					</span>
				))}
			</div>
			<div
				className="ob-reveal mt-[1.4em] border-t pt-[1.2em]"
				style={cue(3700)}
			>
				<Author person="leo" time="9:43 AM" />
				<p className="mt-[0.6em]">Love the new shapes!</p>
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
			<span className="rounded-[0.28em] bg-indigo-500/15 px-[0.2em] text-indigo-700 dark:text-indigo-300">
				@Maya Chen
			</span>{" "}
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
					<span className="ml-auto grid size-[1.75em] place-items-center rounded-full bg-foreground text-background">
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
