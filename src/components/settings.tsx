import { ArrowLeftIcon, BuildingsIcon, UserCircleIcon } from "@phosphor-icons/react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Link, useRouter } from "@tanstack/react-router";
import { type ReactNode, useState } from "react";
import { ChannelIcon } from "#/components/channel-icon.tsx";
import { WorkspaceShell } from "#/components/shell.tsx";
import { Button, buttonVariants } from "#/components/ui/button.tsx";
import { Input } from "#/components/ui/input.tsx";
import { Label } from "#/components/ui/label.tsx";
import { notifySuccess } from "#/components/ui/toast.tsx";
import {
	type Channel,
	type Workspace,
	workspaceOptions,
} from "#/lib/workspace.ts";

export function useSettingsWorkspace(initial: Workspace) {
	const { data } = useQuery({
		...workspaceOptions(initial.user.id),
		initialData: initial,
	});
	return data;
}

function SettingsNavigation({ workspace, close }: { workspace: Workspace; close?: () => void }) {
	const link = "ui-row flex h-[34px] shrink-0 items-center gap-2 rounded-lg px-2 text-sm font-medium text-foreground/70 outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/60 aria-[current=page]:text-foreground pointer-coarse:h-11 [&_svg]:size-4 [&_svg]:shrink-0";
	const activeOptions = { exact: true, includeSearch: false };
	return (
		<nav aria-label="Settings" className="workspace-nav flex h-full flex-col overflow-y-auto overscroll-contain px-2 pb-4">
			<h2 className="mb-2 flex h-14 shrink-0 items-center px-2 text-body font-semibold tracking-[-0.01em]">Settings</h2>
			<Link to="/settings/account" replace onClick={close} activeOptions={activeOptions} className={link}>
				<UserCircleIcon /> Account
			</Link>
			<Link to="/settings/workspace" replace onClick={close} activeOptions={activeOptions} className={link}>
				<BuildingsIcon /> Workspace
			</Link>
			{workspace.channels.length > 0 && (
				<h3 className="mt-5 mb-0.5 px-2 py-1.5 text-xs font-medium text-muted-foreground">Channels</h3>
			)}
			{workspace.channels.map((item) => (
				<Link
					key={item.id}
					to="/settings/channels/$channelId"
					params={{ channelId: item.id }}
					replace
					onClick={close}
					activeOptions={activeOptions}
					className={link}
				>
					<ChannelIcon channel={item} />
					<span className="truncate">{item.name}</span>
				</Link>
			))}
		</nav>
	);
}

export function SettingsPage({
	title,
	workspace,
	channel,
	children,
}: {
	workspace: Workspace;
	title: string;
	channel?: Channel;
	children: ReactNode;
}) {
	const router = useRouter();
	const back = buttonVariants({
		variant: "ghost",
		size: "sm",
		className: "min-w-0 shrink text-muted-foreground",
	});
	return (
		<WorkspaceShell
			workspace={workspace}
			section="settings"
			sidebar={workspace.canManageWorkspace ? (close) => <SettingsNavigation workspace={workspace} close={close} /> : undefined}
			title={
				channel ? (
					<Link
						className={back}
						to="/channels/$channelId"
						params={{ channelId: channel.slug }}
					>
						<ArrowLeftIcon />
						<span className="truncate">Back to #{channel.name}</span>
					</Link>
				) : (
					<Button
						className={back}
						variant="ghost"
						size="sm"
						onClick={() => {
							if (router.history.canGoBack()) router.history.back();
							else void router.navigate({ to: "/", replace: true });
						}}
					>
						<ArrowLeftIcon /> Back to app
					</Button>
				)
			}
		>
			<div className="ui-scroller min-h-0 flex-1 overflow-y-auto overscroll-y-contain bg-foreground/[0.025] dark:bg-transparent">
				<div className="mx-auto w-full max-w-[44rem] px-4 pt-5 pb-16 text-sm sm:px-8 sm:pt-6">
					<h1 className="mb-7 px-4 text-2xl leading-8 font-medium tracking-[-0.025em] [overflow-wrap:anywhere] sm:text-[26px]">
						{title}
					</h1>
					{children}
				</div>
			</div>
		</WorkspaceShell>
	);
}

export function SettingsGroup({ children }: { children: ReactNode }) {
	return (
		<div className="divide-y rounded-2xl border bg-card px-4 shadow-xs">
			{children}
		</div>
	);
}

export function SettingsRow({
	title,
	description,
	children,
}: {
	title: ReactNode;
	description?: ReactNode;
	children: ReactNode;
}) {
	return (
		<div className="flex min-h-16 flex-wrap items-center justify-between gap-x-5 gap-y-3 py-4">
			<div className="min-w-0 flex-[1_1_9rem] [overflow-wrap:anywhere]">
				<div className="text-md font-medium">{title}</div>
				{description && (
					<div className="mt-0.5 text-muted-foreground">{description}</div>
				)}
			</div>
			{children}
		</div>
	);
}

export function NameForm({
	value,
	kind = "display",
	onSave,
}: {
	value: string;
	kind?: "display" | "workspace" | "channel";
	onSave: (name: string) => Promise<void>;
}) {
	const channel = kind === "channel";
	const label = {
		display: "Display name",
		workspace: "Workspace name",
		channel: "Channel name",
	}[kind];
	const [draft, setDraft] = useState<string>();
	const save = useMutation({
		mutationFn: onSave,
		onSuccess: () => {
			setDraft(undefined);
			notifySuccess(`${label} updated.`);
		},
	});
	const name = draft ?? value;
	const trimmed = name.trim();
	const disabled =
		save.isPending ||
		!trimmed ||
		trimmed === value ||
		(kind !== "display" && trimmed.length < 2) ||
		(channel && !/[a-z0-9]/i.test(trimmed));
	return (
		<form
			className="py-4"
			onSubmit={(e) => {
				e.preventDefault();
				if (!disabled) save.mutate(trimmed);
			}}
		>
			<div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
				<div className="min-w-0 flex-[1_1_9rem]">
					<Label className="text-md leading-5" htmlFor="settings-name">{label}</Label>
					{channel && (
						<p className="mt-0.5 text-muted-foreground" id="channel-name-hint">
							Renaming this channel can change its link.
						</p>
					)}
				</div>
				<div className="flex w-full min-w-0 items-center gap-2.5 sm:max-w-[24rem]">
				<Input
					id="settings-name"
					value={name}
					aria-invalid={save.isError || undefined}
					aria-describedby={save.isError ? "name-error" : channel ? "channel-name-hint" : undefined}
					onChange={(e) => {
						setDraft(e.target.value);
						save.reset();
					}}
					required
					maxLength={channel ? 40 : 80}
					readOnly={save.isPending}
				/>
				<Button type="submit" loading={save.isPending} disabled={disabled}>
					Save changes
				</Button>
				</div>
			</div>
			{save.isError && (
				<p role="alert" id="name-error" className="mt-2 text-destructive">
					{channel
						? "Could not save this name. Try a different channel name."
						: "Could not save your changes. Try again."}
				</p>
			)}
		</form>
	);
}
