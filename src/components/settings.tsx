import { ArrowLeftIcon } from "@phosphor-icons/react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Link, useCanGoBack, useRouter } from "@tanstack/react-router";
import { type ReactNode, useState } from "react";
import { WorkspaceShell } from "#/components/shell.tsx";
import { Button, buttonVariants } from "#/components/ui/button.tsx";
import { Input } from "#/components/ui/input.tsx";
import { Label } from "#/components/ui/label.tsx";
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

export function SettingsPage({
	workspace,
	channel,
	children,
}: {
	workspace: Workspace;
	channel?: Channel;
	children: ReactNode;
}) {
	const router = useRouter();
	const canGoBack = useCanGoBack();
	const back = buttonVariants({
		variant: "ghost",
		size: "sm",
		className: "min-w-0 shrink text-muted-foreground",
	});
	return (
		<WorkspaceShell
			workspace={workspace}
			section="settings"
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
				) : canGoBack ? (
					<Button
						className={back}
						variant="ghost"
						size="sm"
						onClick={() => router.history.back()}
					>
						<ArrowLeftIcon /> Back
					</Button>
				) : (
					<Link className={back} to="/">
						<ArrowLeftIcon /> Back to feed
					</Link>
				)
			}
		>
			<div className="ui-scroller min-h-0 flex-1 overflow-y-auto overscroll-y-contain">
				<div className="mx-auto w-full max-w-[40rem] px-5 pt-5 pb-16 text-sm sm:px-8 sm:pt-10">
					<h1 className="mb-6 text-xl font-semibold tracking-[-0.025em]">
						{channel ? "Channel settings" : "Account settings"}
					</h1>
					{children}
				</div>
			</div>
		</WorkspaceShell>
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
		<div className="flex flex-wrap items-center justify-between gap-x-5 gap-y-3">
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
	channel = false,
	onSave,
}: {
	value: string;
	channel?: boolean;
	onSave: (name: string) => Promise<void>;
}) {
	const [draft, setDraft] = useState<string>();
	const save = useMutation({
		mutationFn: onSave,
		onSuccess: () => setDraft(undefined),
	});
	const name = draft ?? value;
	const trimmed = name.trim();
	const disabled =
		save.isPending ||
		!trimmed ||
		trimmed === value ||
		(channel && (trimmed.length < 2 || !/[a-z0-9]/i.test(trimmed)));
	return (
		<form
			className="grid gap-2"
			onSubmit={(e) => {
				e.preventDefault();
				if (!disabled) save.mutate(trimmed);
			}}
		>
			<Label htmlFor="settings-name">
				{channel ? "Channel name" : "Display name"}
			</Label>
			<div className="flex min-w-0 items-center gap-3">
				<Input
					id="settings-name"
					value={name}
					onChange={(e) => {
						setDraft(e.target.value);
						save.reset();
					}}
					required
					maxLength={channel ? 40 : 80}
					readOnly={save.isPending}
				/>
				<Button type="submit" disabled={disabled}>
					{save.isPending ? "Saving…" : "Save changes"}
				</Button>
			</div>
			{save.isError ? (
				<p role="alert" className="text-destructive">
					{channel
						? "Could not save this name. Try a different channel name."
						: "Could not save your changes. Try again."}
				</p>
			) : save.isSuccess ? (
				<output className="text-muted-foreground">
					{channel ? "Channel name updated." : "Display name updated."}
				</output>
			) : (
				<p className="text-muted-foreground">
					{channel
						? "Renaming this channel can change its link."
						: "Your display name is shared across all your workspaces."}
				</p>
			)}
		</form>
	);
}
