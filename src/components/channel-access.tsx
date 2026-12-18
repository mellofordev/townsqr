import { LockSimpleIcon, UsersIcon } from "@phosphor-icons/react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Avatar } from "#/components/avatar.tsx";
import { SettingsGroup } from "#/components/settings.tsx";
import { Button } from "#/components/ui/button.tsx";
import { Input } from "#/components/ui/input.tsx";
import { notifySuccess } from "#/components/ui/toast.tsx";
import { workspaceKeys } from "#/lib/query-keys.ts";
import {
	type Channel,
	getChannelAccess,
	updateChannelAccess,
	type Workspace,
	workspaceOptions,
} from "#/lib/workspace.ts";

type Access = Awaited<ReturnType<typeof getChannelAccess>>;

export function ChannelAccess({
	workspace,
	channel,
}: {
	workspace: Workspace;
	channel: Channel;
}) {
	const client = useQueryClient();
	const target = { organizationId: workspace.id, channelId: channel.id };
	const queryKey = [
		...workspaceKeys(workspace.user.id, workspace.id).access,
		channel.id,
	];
	const access = useQuery({
		queryKey,
		queryFn: () => getChannelAccess({ data: target }),
		retry: false,
		gcTime: 0,
	});
	if (access.isPending)
		return (
			<output className="text-muted-foreground">Loading channel access…</output>
		);
	if (access.isError)
		return (
			<div className="flex items-center gap-3">
				<p role="alert">Could not load channel access.</p>
				<Button variant="outline" onClick={() => void access.refetch()}>
					Try again
				</Button>
			</div>
		);
	return (
		<AccessForm
			access={access.data}
			onSave={async (memberIds) => {
				await updateChannelAccess({ data: { ...target, memberIds } });
				await Promise.all([
					client.invalidateQueries({ queryKey }),
					client.invalidateQueries({
						queryKey: workspaceOptions(workspace.user.id).queryKey,
					}),
				]);
			}}
		/>
	);
}

export function AccessForm({
	access,
	onSave,
}: {
	access: Access;
	onSave: (memberIds: string[] | null) => Promise<void>;
}) {
	const [draft, setDraft] = useState<{
		restricted: boolean;
		ids: Set<string>;
	}>();
	const [filter, setFilter] = useState("");
	const save = useMutation({
		mutationFn: onSave,
		onSuccess: () => {
			setDraft(undefined);
			notifySuccess("Channel access updated.");
		},
	});
	const { members } = access;
	const selected = members.filter((m) => m.selected && !m.automatic);
	const restricted = draft?.restricted ?? access.restricted;
	const ids = draft?.ids ?? new Set(selected.map((m) => m.id));
	const changed =
		restricted !== access.restricted ||
		(restricted &&
			(selected.length !== ids.size || selected.some((m) => !ids.has(m.id))));
	const matches = members.filter((m) =>
		`${m.name} ${m.email}`.toLowerCase().includes(filter.trim().toLowerCase()),
	);
	return (
		<form
			onSubmit={(event) => {
				event.preventDefault();
				if (changed && !save.isPending)
					save.mutate(restricted ? [...ids] : null);
			}}
		>
			<fieldset disabled={save.isPending} className="min-w-0">
				<legend className="mb-3 px-4 text-body font-semibold">
					Who can read and post?
				</legend>
				<SettingsGroup>
					{[
						{
							value: false,
							icon: UsersIcon,
							title: "Everyone in the workspace",
							description:
								"All current and future members can access this channel.",
						},
						{
							value: true,
							icon: LockSimpleIcon,
							title: "Restricted",
							description:
								"Only owners, admins and the members you select have access.",
						},
					].map(({ value, icon: Icon, title, description }) => (
						<label
							key={title}
							className="flex cursor-pointer items-center gap-3 py-4"
						>
							<Icon className="size-5 shrink-0 text-muted-foreground" />
							<span className="flex-1">
								<span className="block text-md font-medium">{title}</span>
								<span className="mt-0.5 block text-muted-foreground">
									{description}
								</span>
							</span>
							<input
								className="size-4 accent-foreground"
								type="radio"
								name="access"
								checked={restricted === value}
								onChange={() => {
									save.reset();
									setDraft({ restricted: value, ids });
								}}
							/>
						</label>
					))}
				</SettingsGroup>
				{restricted && (
					<div className="mt-6">
						<div className="mb-3 flex flex-wrap items-center justify-between gap-3 px-4">
							<h2 className="text-md font-medium">Workspace members</h2>
							<span className="text-muted-foreground">
								{members.filter((m) => m.automatic || ids.has(m.id)).length} of{" "}
								{members.length} with access
							</span>
						</div>
						{members.length > 5 && (
							<Input
								type="search"
								aria-label="Find members"
								placeholder="Find by name or email"
								value={filter}
								onChange={(e) => setFilter(e.target.value)}
								onKeyDown={(e) => {
									if (e.key === "Enter") e.preventDefault();
								}}
								className="mb-2"
							/>
						)}
						<div className="max-h-64 divide-y overflow-y-auto rounded-2xl border bg-card px-4 shadow-xs">
							{matches.map((m) => (
								<label
									key={m.id}
									className="flex items-center gap-3 py-2.5 pr-1 has-enabled:cursor-pointer"
								>
									<Avatar name={m.name} image={m.image} />
									<span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
										<span className="block font-medium">{m.name}</span>
										<span className="block text-xs text-muted-foreground">
											{m.email}
										</span>
									</span>
									{m.automatic && (
										<span className="text-xs text-muted-foreground capitalize">
											{m.role}
										</span>
									)}
									<input
										type="checkbox"
										className="size-4 shrink-0 accent-foreground"
										checked={m.automatic || ids.has(m.id)}
										disabled={m.automatic}
										onChange={(e) => {
											const next = new Set(ids);
											if (e.target.checked) next.add(m.id);
											else next.delete(m.id);
											save.reset();
											setDraft({ restricted, ids: next });
										}}
									/>
								</label>
							))}
							{!matches.length && (
								<p className="py-3 text-muted-foreground">No members found.</p>
							)}
						</div>
					</div>
				)}
			</fieldset>
			<div className="mt-6 flex flex-wrap items-center justify-end gap-3">
				{save.isError && (
					<p role="alert" className="mr-auto text-destructive">
						Could not save access. Try again.
					</p>
				)}
				{!restricted && access.restricted && (
					<p className="mr-auto text-muted-foreground">
						Everyone in this workspace will see all past posts.
					</p>
				)}
				{changed && (
					<Button
						type="button"
						variant="ghost"
						disabled={save.isPending}
						onClick={() => {
							setDraft(undefined);
							save.reset();
						}}
					>
						Cancel
					</Button>
				)}
				<Button type="submit" disabled={!changed} loading={save.isPending}>
					Save changes
				</Button>
			</div>
		</form>
	);
}
