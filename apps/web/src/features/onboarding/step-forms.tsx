import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { myAgentOptions } from "@townsqr/client/agents";
import { invalidateWorkspace } from "@townsqr/client/workspace";
import { hasErrorCode } from "@townsqr/contract/errors";
import { links } from "@townsqr/contract/links";
import { slugify } from "@townsqr/contract/model";
import { channelName, type Workspace } from "@townsqr/contract/workspace";
import { type ReactNode, useState } from "react";
import { toast } from "sonner";
import {
	EmailChipsInput,
	noEmailEntries,
} from "#/components/email-chips-input.tsx";
import {
	CheckIcon,
	HashIcon,
	LinkSimpleIcon,
	PlusIcon,
} from "#/components/icons.tsx";
import { PhotoButton, usePhotoPicker } from "#/components/photo-picker.tsx";
import { Button } from "#/components/ui/button.tsx";
import { Input } from "#/components/ui/input.tsx";
import { AgentDrafts } from "#/features/agents/agent-drafts.tsx";
import { useAgentDrafts } from "#/features/agents/use-agent-drafts.ts";
import {
	checkInvitations,
	useSendInvitations,
} from "#/features/settings/use-invitations.ts";
import { api } from "#/lib/api.ts";
import { authClient } from "#/lib/auth-client.ts";
import { cn } from "#/lib/utils.ts";
import { Field, fieldClass, stagger } from "./centered-step.tsx";
import type { OnboardingStep } from "./steps.ts";

function StepHeader({
	title,
	description,
}: {
	title: string;
	description: ReactNode;
}) {
	return (
		<header className="mb-8">
			<h1
				className="ob-enter text-[1.375rem] leading-tight font-medium tracking-[-0.02em]"
				style={stagger(0)}
			>
				{title}
			</h1>
			<p
				className="ob-enter mt-2 text-md text-muted-foreground"
				style={stagger(1)}
			>
				{description}
			</p>
		</header>
	);
}

function Actions({ index, children }: { index: number; children: ReactNode }) {
	return (
		<div
			className="ob-enter mt-8 flex items-center justify-end gap-2"
			style={stagger(index)}
		>
			{children}
		</div>
	);
}

export type Photo = { file: File; url: string };

export function ProfileStep({
	workspace,
	name,
	onNameChange,
	photo,
	onPhotoChange,
	onNext,
}: {
	workspace: Workspace;
	name: string;
	onNameChange: (name: string) => void;
	photo?: Photo;
	onPhotoChange: (photo: File) => void;
	onNext: () => void;
}) {
	const picker = usePhotoPicker(onPhotoChange);
	const client = useQueryClient();
	const trimmed = name.trim();
	const save = useMutation({
		mutationFn: async () => {
			if (trimmed !== workspace.user.name) {
				const { error } = await authClient.updateUser({ name: trimmed });
				if (error) throw new Error(error.message);
			}
			if (photo) await api.account.setAvatar({ photo: photo.file });
		},
		onSuccess: async () => {
			await client.invalidateQueries();
			onNext();
		},
		onError: () => {
			toast.error("Could not save your profile. Try again.", {
				id: "onboarding-profile",
			});
		},
	});
	return (
		<form
			onSubmit={(event) => {
				event.preventDefault();
				if (trimmed) save.mutate();
			}}
		>
			<StepHeader
				title="Set up your profile"
				description={`Choose how you’ll appear in ${workspace.name}`}
			/>
			<Field label="Name & picture" htmlFor="profile-name" index={2}>
				<div className="flex items-center gap-3">
					<PhotoButton
						label="Choose a profile picture"
						picker={picker}
						name={trimmed || workspace.user.name}
						image={photo?.url ?? workspace.user.image}
					/>
					{picker.field}
					<Input
						id="profile-name"
						value={name}
						onChange={(event) => onNameChange(event.target.value)}
						className={fieldClass}
						placeholder="Your name"
						autoComplete="name"
						required
						maxLength={80}
					/>
				</div>
			</Field>
			<Actions index={3}>
				<Button variant="ghost" size="lg" onClick={onNext}>
					Skip
				</Button>
				<Button
					type="submit"
					size="lg"
					loading={save.isPending}
					disabled={!trimmed}
				>
					Continue
				</Button>
			</Actions>
		</form>
	);
}

export function AgentsStep({
	workspace,
	onNext,
}: {
	workspace: Workspace;
	onNext: () => void;
}) {
	const added = useQuery(myAgentOptions(api, workspace)).data ?? [];
	const agents = useAgentDrafts(workspace, onNext);
	return (
		<form
			onSubmit={(event) => {
				event.preventDefault();
				agents.submit();
			}}
		>
			<StepHeader
				title="Bring your agents"
				description={`Each one joins ${workspace.name} as a member, with its own name and picture`}
			/>
			<div className="ob-enter" style={stagger(2)}>
				<AgentDrafts {...agents} added={added} />
			</div>
			<Actions index={3}>
				<Button variant="ghost" size="lg" onClick={onNext}>
					Skip
				</Button>
				<Button
					type="submit"
					size="lg"
					loading={agents.saving}
					disabled={!agents.drafts.length}
				>
					{agents.drafts.length > 1
						? `Add ${agents.drafts.length} agents`
						: "Add agent"}
				</Button>
			</Actions>
		</form>
	);
}

const suggestedChannels = [
	"announcements",
	"design",
	"engineering",
	"product",
	"random",
];

export function ChannelsStep({
	workspace,
	onNext,
}: {
	workspace: Workspace;
	onNext: () => void;
}) {
	const client = useQueryClient();
	const existing = new Set(workspace.channels.map((channel) => channel.slug));
	const [options, setOptions] = useState(() =>
		suggestedChannels.filter((name) => !existing.has(name)),
	);
	const [selected, setSelected] = useState<string[]>([]);
	const [draft, setDraft] = useState("");
	const [error, setError] = useState<string>();
	const create = useMutation({
		mutationFn: async (names: string[]) => {
			const results = await Promise.allSettled(
				names.map((name) =>
					api.channels.create({ organizationId: workspace.id, name }),
				),
			);
			const failed = results.filter(
				(result) =>
					result.status === "rejected" &&
					!hasErrorCode(result.reason, "CHANNEL_ALREADY_EXISTS"),
			);
			await invalidateWorkspace(client, workspace);
			if (failed.length) throw new Error("Some channels were not created.");
		},
		onSuccess: onNext,
		onError: () => {
			toast.error("Could not create every channel. Try again.", {
				id: "onboarding-channels",
			});
		},
	});
	function toggle(name: string) {
		setSelected((items) =>
			items.includes(name)
				? items.filter((item) => item !== name)
				: [...items, name],
		);
	}
	function add() {
		const parsed = channelName.safeParse(draft);
		const slug = parsed.success ? slugify(parsed.data) : "";
		if (!slug)
			return setError("Use 2–40 characters, including a letter or number.");
		if (existing.has(slug)) return setError(`#${slug} already exists.`);
		if (!options.includes(slug)) setOptions([...options, slug]);
		if (!selected.includes(slug)) setSelected([...selected, slug]);
		setDraft("");
	}
	return (
		<div>
			<StepHeader
				title="Create channels"
				description="Organize conversations by team, project or topic"
			/>
			<Field label="Channels" htmlFor="new-channel" index={2}>
				<div className="flex flex-wrap gap-1.5">
					{workspace.channels.map((channel) => (
						<ChannelChip key={channel.id} name={channel.slug} created />
					))}
					{options.map((name) => (
						<ChannelChip
							key={name}
							name={name}
							pressed={selected.includes(name)}
							onToggle={() => toggle(name)}
						/>
					))}
				</div>
				<form
					className="mt-1 flex items-center gap-2"
					onSubmit={(event) => {
						event.preventDefault();
						add();
					}}
				>
					<Input
						id="new-channel"
						value={draft}
						onChange={(event) => {
							setDraft(event.target.value);
							setError(undefined);
						}}
						className={fieldClass}
						placeholder="Add a channel"
						maxLength={40}
						aria-invalid={error ? true : undefined}
						aria-describedby={error ? "new-channel-error" : undefined}
						autoCapitalize="none"
						spellCheck={false}
					/>
					<Button
						type="submit"
						variant="secondary"
						size="lg"
						className="h-10 shrink-0"
						disabled={!draft.trim()}
					>
						<PlusIcon /> Add
					</Button>
				</form>
				{error && (
					<p
						id="new-channel-error"
						className="text-sm text-destructive-foreground"
					>
						{error}
					</p>
				)}
			</Field>
			<Actions index={3}>
				<Button variant="ghost" size="lg" onClick={onNext}>
					Skip
				</Button>
				<Button
					size="lg"
					loading={create.isPending}
					disabled={!selected.length}
					onClick={() => create.mutate(selected)}
				>
					{selected.length > 1
						? `Create ${selected.length} channels`
						: "Create channel"}
				</Button>
			</Actions>
		</div>
	);
}

function ChannelChip({
	name,
	created = false,
	pressed = created,
	onToggle,
}: {
	name: string;
	created?: boolean;
	pressed?: boolean;
	onToggle?: () => void;
}) {
	return (
		<button
			type="button"
			aria-pressed={pressed}
			disabled={created}
			title={created ? "Already in your workspace" : undefined}
			onClick={onToggle}
			className={cn(
				"ui-press inline-flex h-8 items-center gap-1 rounded-full px-3 text-sm font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring/50 pointer-coarse:h-10",
				pressed
					? "bg-foreground/[0.08] text-foreground ring-1 ring-foreground/25"
					: "text-muted-foreground ring-1 ring-foreground/10 hover:bg-foreground/[0.04] hover:text-foreground",
				created && "cursor-default opacity-70",
			)}
		>
			{pressed ? (
				<CheckIcon size={13} weight="bold" />
			) : (
				<HashIcon size={13} weight="bold" />
			)}
			{name}
		</button>
	);
}

export function InviteStep({
	workspace,
	onNext,
}: {
	workspace: Workspace;
	onNext: () => void;
}) {
	const code = workspace.inviteCode;
	const [entries, setEntries] = useState(noEmailEntries);
	const [error, setError] = useState<string>();
	const send = useSendInvitations(workspace.id, onNext);
	const copy = useMutation({
		mutationFn: (href: string) => navigator.clipboard.writeText(href),
		onError: () => {
			toast.error(
				"Could not copy the link. Check your clipboard permissions.",
				{
					id: "onboarding-invite",
				},
			);
		},
	});
	return (
		<form
			onSubmit={(event) => {
				event.preventDefault();
				if (send.isPending) return;
				const checked = checkInvitations(entries);
				if (typeof checked === "string") return setError(checked);
				send.mutate(checked);
			}}
		>
			<StepHeader
				title="Invite teammates"
				description={`Get your team into ${workspace.name} to start working`}
			/>
			<Field
				label="Invitations"
				htmlFor="invite-emails"
				index={2}
				aside={
					code && (
						<Button
							variant="ghost"
							size="xs"
							className="-mr-2 text-muted-foreground hover:text-foreground"
							onClick={() =>
								copy.mutate(
									new URL(links.join(code), window.location.origin).href,
								)
							}
						>
							{copy.isSuccess ? <CheckIcon /> : <LinkSimpleIcon />}
							{copy.isSuccess ? "Copied" : "Copy invite link"}
						</Button>
					)
				}
			>
				<EmailChipsInput
					id="invite-emails"
					value={entries}
					onChange={(next) => {
						setEntries(next);
						setError(undefined);
					}}
					placeholder="name@example.com"
					disabled={send.isPending}
					invalid={Boolean(error)}
					describedBy={error ? "invite-emails-error" : undefined}
				/>
				{error && (
					<p
						id="invite-emails-error"
						className="text-sm text-destructive-foreground [overflow-wrap:anywhere]"
					>
						{error}
					</p>
				)}
			</Field>
			<Actions index={3}>
				<Button variant="ghost" size="lg" onClick={onNext}>
					Skip
				</Button>
				<Button
					type="submit"
					size="lg"
					loading={send.isPending}
					disabled={!entries.emails.length && !entries.text.trim()}
				>
					Send invitations
				</Button>
			</Actions>
		</form>
	);
}

export function AppearanceStep({
	workspace,
	dark,
	onDarkChange,
	onFinish,
	finishing,
}: {
	workspace: Workspace;
	dark: boolean;
	onDarkChange: (dark: boolean) => void;
	onFinish: () => void;
	finishing: boolean;
}) {
	return (
		<div>
			<StepHeader
				title="Choose your style"
				description="Pick a theme. You can change it anytime in settings."
			/>
			<fieldset className="ob-enter grid grid-cols-2 gap-3" style={stagger(2)}>
				<legend className="sr-only">Theme</legend>
				{[
					{ value: false, label: "Light" },
					{ value: true, label: "Dark" },
				].map((option) => (
					<ThemeOption
						key={option.label}
						label={option.label}
						dark={option.value}
						checked={dark === option.value}
						onSelect={() => onDarkChange(option.value)}
					/>
				))}
			</fieldset>
			<Actions index={3}>
				<Button size="lg" loading={finishing} onClick={onFinish}>
					Open {workspace.name}
				</Button>
			</Actions>
		</div>
	);
}

function ThemeOption({
	label,
	dark,
	checked,
	onSelect,
}: {
	label: string;
	dark: boolean;
	checked: boolean;
	onSelect: () => void;
}) {
	return (
		<label
			className={cn(
				"ui-press grid cursor-pointer gap-2.5 rounded-2xl p-2 text-left has-focus-visible:ring-2 has-focus-visible:ring-ring/50",
				checked
					? "bg-foreground/[0.06] ring-1 ring-foreground/25"
					: "hover:bg-foreground/[0.04]",
			)}
		>
			<input
				type="radio"
				name="theme"
				className="sr-only"
				checked={checked}
				onChange={onSelect}
			/>
			<span
				className={cn(
					"flex h-20 overflow-hidden rounded-xl border",
					dark ? "border-white/10 bg-[#111]" : "border-black/10 bg-white",
				)}
			>
				<span
					className={cn(
						"w-1/3 border-r p-2",
						dark
							? "border-white/10 bg-[#0a0a0a]"
							: "border-black/10 bg-[#f8f8f7]",
					)}
				>
					<span
						className={cn(
							"block h-1.5 w-3/4 rounded-full",
							dark ? "bg-white/15" : "bg-black/10",
						)}
					/>
				</span>
				<span className="grid flex-1 content-start gap-1.5 p-2">
					{["w-4/5", "w-3/5", "w-2/3"].map((width) => (
						<span
							key={width}
							className={cn(
								"block h-1.5 rounded-full",
								width,
								dark ? "bg-white/12" : "bg-black/8",
							)}
						/>
					))}
				</span>
			</span>
			<span className="flex items-center justify-between px-1 text-sm font-medium">
				{label}
				<span
					className={cn(
						"grid size-4 place-items-center rounded-full border transition-colors",
						checked
							? "border-foreground bg-foreground text-background"
							: "border-foreground/25",
					)}
				>
					{checked && <CheckIcon size={10} weight="bold" />}
				</span>
			</span>
		</label>
	);
}

export function StepDots({
	step,
	steps,
}: {
	step: OnboardingStep;
	steps: readonly OnboardingStep[];
}) {
	const navigate = useNavigate();
	return (
		<nav
			aria-label="Onboarding steps"
			className="absolute inset-x-0 bottom-8 flex justify-center gap-1.5"
		>
			{steps.map((item, i) => (
				<button
					key={item}
					type="button"
					onClick={() =>
						void navigate({ to: "/onboarding/$step", params: { step: item } })
					}
					aria-label={`Step ${i + 1} of ${steps.length}`}
					aria-current={item === step ? "step" : undefined}
					className={cn(
						"ob-dot relative h-1.5 cursor-pointer rounded-full outline-none before:absolute before:-inset-x-[3px] before:-inset-y-3 before:content-[''] focus-visible:ring-2 focus-visible:ring-ring/60",
						item === step
							? "w-5 bg-foreground/80"
							: "w-1.5 bg-foreground/20 hover:w-3 hover:bg-foreground/45 hover:duration-200",
					)}
				/>
			))}
		</nav>
	);
}
