import { CameraIcon, CheckIcon, LinkSimpleIcon } from "@phosphor-icons/react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { links } from "@townsqr/contract/links";
import type { Workspace } from "@townsqr/contract/workspace";
import { type ReactNode, useRef } from "react";
import { toast } from "sonner";
import { Avatar } from "#/components/avatar.tsx";
import { Field, fieldClass, stagger } from "#/components/onboarding/shell.tsx";
import {
	type OnboardingStep,
	onboardingSteps,
} from "#/components/onboarding/steps.ts";
import { thumbnail } from "#/components/settings/picture-editor.tsx";
import { Button } from "#/components/ui/button.tsx";
import { Input } from "#/components/ui/input.tsx";
import { api } from "#/lib/api.ts";
import { authClient } from "#/lib/auth-client.ts";
import { cn } from "#/lib/utils.ts";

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
	const picker = useRef<HTMLInputElement>(null);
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
	const choose = useMutation({
		mutationFn: async (file: File) =>
			new File([await thumbnail(file, "photo")], "avatar.jpg", {
				type: "image/jpeg",
			}),
		onSuccess: onPhotoChange,
		onError: (cause) => {
			toast.error(
				cause instanceof Error ? cause.message : "Could not use this image.",
				{ id: "onboarding-photo" },
			);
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
					<Button
						variant="ghost"
						size="icon-lg"
						aria-label="Choose a profile picture"
						className="group/photo relative size-10 shrink-0 overflow-hidden p-0"
						loading={choose.isPending}
						onClick={() => picker.current?.click()}
					>
						<Avatar
							name={trimmed || workspace.user.name}
							image={photo?.url ?? workspace.user.image}
							className="size-10 text-xs"
						/>
						<span className="absolute inset-0 grid place-items-center rounded-full bg-black/45 text-white opacity-0 transition-opacity group-hover/photo:opacity-100">
							<CameraIcon size={16} />
						</span>
					</Button>
					<input
						ref={picker}
						type="file"
						accept="image/png,image/jpeg,image/webp"
						hidden
						onChange={(event) => {
							const file = event.target.files?.[0];
							event.target.value = "";
							if (file) choose.mutate(file);
						}}
					/>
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

export function InviteStep({
	workspace,
	onNext,
}: {
	workspace: Workspace;
	onNext: () => void;
}) {
	const code = workspace.inviteCode;
	const url = code
		? new URL(links.join(code), window.location.origin).href
		: null;
	const copy = useMutation({
		mutationFn: (href: string) => navigator.clipboard.writeText(href),
		onError: () => {
			toast.error("Could not copy the link. Select it to copy it manually.", {
				id: "onboarding-invite",
			});
		},
	});
	return (
		<div>
			<StepHeader
				title="Invite your team"
				description="TownSqr comes alive when your teammates join"
			/>
			{url ? (
				<Field label="Invite link" htmlFor="invite-link" index={2}>
					<div className="flex items-center gap-2">
						<Input
							id="invite-link"
							readOnly
							value={url}
							className={cn(fieldClass, "font-mono text-sm md:text-sm")}
							onFocus={(event) => event.target.select()}
						/>
						<Button
							variant="secondary"
							size="lg"
							className="h-10 shrink-0"
							onClick={() => copy.mutate(url)}
						>
							{copy.isSuccess ? <CheckIcon /> : <LinkSimpleIcon />}
							{copy.isSuccess ? "Copied" : "Copy"}
						</Button>
					</div>
					<p className="text-sm text-muted-foreground">
						Anyone with this link can join. You can reset it in settings.
					</p>
				</Field>
			) : (
				<p
					className="ob-enter text-md text-muted-foreground"
					style={stagger(2)}
				>
					Invite links are turned off for this workspace. You can invite people
					from settings.
				</p>
			)}
			<Actions index={3}>
				{!copy.isSuccess && (
					<Button variant="ghost" size="lg" onClick={onNext}>
						Skip
					</Button>
				)}
				<Button size="lg" onClick={onNext}>
					Continue
				</Button>
			</Actions>
		</div>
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

export function StepDots({ step }: { step: OnboardingStep }) {
	return (
		<nav
			aria-label="Onboarding steps"
			className="absolute inset-x-0 bottom-8 flex justify-center gap-1.5"
		>
			{onboardingSteps.map((item, i) => (
				<Link
					key={item}
					to="/onboarding/$step"
					params={{ step: item }}
					aria-label={`Step ${i + 1} of ${onboardingSteps.length}`}
					aria-current={item === step ? "step" : undefined}
					className={cn(
						"ob-dot h-1.5 rounded-full",
						item === step
							? "w-5 bg-foreground/80"
							: "w-1.5 bg-foreground/20 hover:bg-foreground/45",
					)}
				/>
			))}
		</nav>
	);
}
