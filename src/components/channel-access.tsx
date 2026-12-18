import { LockSimpleIcon, UsersIcon } from "@phosphor-icons/react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Avatar } from "#/components/avatar.tsx";
import { SettingsGroup } from "#/components/settings.tsx";
import { Button } from "#/components/ui/button.tsx";
import { Input } from "#/components/ui/input.tsx";
import { mutationToast } from "#/lib/mutation-toast.ts";
import { workspaceKeys } from "#/lib/query-keys.ts";
import {
	type Channel,
	getChannelAccess,
	updateChannelAccess,
	type Workspace,
	workspaceOptions,
} from "#/lib/workspace.ts";

type Access = Awaited<ReturnType<typeof getChannelAccess>>;

const accessOptions = [
	{
		value: false,
		icon: UsersIcon,
		title: "Everyone",
		description: "All current and future members can access this channel.",
	},
	{
		value: true,
		icon: LockSimpleIcon,
		title: "Restricted",
		description: "Only owners, admins and the members you select have access.",
	},
];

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
			<output className="block px-2 py-2 text-sm text-muted-foreground">
				Loading channel access…
			</output>
		);
	if (access.isError) {
		return (
			<div className="flex items-center gap-3">
				<p role="alert">Could not load channel access.</p>
				<Button variant="outline" onClick={() => void access.refetch()}>
					Try again
				</Button>
			</div>
		);
	}
	async function onSave(memberIds: string[] | null) {
		await updateChannelAccess({ data: { ...target, memberIds } });
		await Promise.all([
			client.invalidateQueries({ queryKey }),
			client.invalidateQueries({
				queryKey: workspaceOptions(workspace.user.id).queryKey,
			}),
		]);
	}
	return <AccessForm access={access.data} onSave={onSave} />;
}

type EditorProps = {
	access: Access;
	onSave: (memberIds: string[] | null) => Promise<void>;
};

function useAccessDraft({ access, onSave }: EditorProps) {
	const [draft, setDraft] = useState<{
		restricted: boolean;
		ids: Set<string>;
	}>();
	const [filter, setFilter] = useState("");
	const save = useMutation({
		mutationFn: onSave,
		onSuccess: () => setDraft(undefined),
		...mutationToast({
			loading: "Saving channel access…",
			success: "Channel access updated.",
			error: "Could not save access. Try again.",
		}),
	});
	const { members } = access;
	const selected = members.filter((m) => m.selected && !m.automatic);
	const restricted = draft?.restricted ?? access.restricted;
	const ids = draft?.ids ?? new Set(selected.map((m) => m.id));
	const changed =
		restricted !== access.restricted ||
		(restricted &&
			(selected.length !== ids.size || selected.some((m) => !ids.has(m.id))));
	const count = members.filter((m) => m.automatic || ids.has(m.id)).length;
	const matches = members.filter((m) =>
		`${m.name} ${m.email}`.toLowerCase().includes(filter.trim().toLowerCase()),
	);
	function selectMember(id: string, checked: boolean) {
		const next = new Set(ids);
		if (checked) next.add(id);
		else next.delete(id);
		setDraft({ restricted, ids: next });
	}
	function submit() {
		if (changed && !save.isPending) save.mutate(restricted ? [...ids] : null);
	}
	return {
		restricted,
		ids,
		changed,
		count,
		matches,
		filter,
		setFilter,
		selectMember,
		submit,
		setRestricted: (restricted: boolean) => {
			setFilter("");
			setDraft({ restricted, ids });
		},
		reset: () => setDraft(undefined),
		saving: save.isPending,
	};
}

export function AccessForm({ access, onSave }: EditorProps) {
	const { members } = access;
	const {
		restricted,
		ids,
		changed,
		count,
		matches,
		filter,
		setFilter,
		selectMember,
		submit,
		setRestricted,
		reset,
		saving,
	} = useAccessDraft({ access, onSave });
	return (
		<form
			onSubmit={(event) => {
				event.preventDefault();
				submit();
			}}
		>
			<fieldset disabled={saving} className="min-w-0">
				<legend className="mb-3 px-4 text-body font-semibold">
					Who can read and post?
				</legend>
				<SettingsGroup>
					{accessOptions.map(({ value, icon: Icon, title, description }) => (
						<label
							key={title}
							className="flex cursor-pointer items-center gap-3 py-3.5"
						>
							<Icon className="size-5 shrink-0 text-muted-foreground" />
							<span className="flex-1">
								<span className="block text-md font-medium">
									{value ? title : "Everyone in the workspace"}
								</span>
								<span className="mt-0.5 block text-muted-foreground">
									{description}
								</span>
							</span>
							<input
								className="size-4 accent-foreground"
								type="radio"
								name="access"
								checked={restricted === value}
								onChange={() => setRestricted(value)}
							/>
						</label>
					))}
				</SettingsGroup>
				{restricted && (
					<div className="mt-6">
						<div className="mb-3 flex flex-wrap items-center justify-between gap-3 px-4">
							<h2 className="text-md font-medium">Workspace members</h2>
							<span className="text-muted-foreground">
								{count} of {members.length} with access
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
										onChange={(e) => selectMember(m.id, e.target.checked)}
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
				{!restricted && access.restricted && (
					<p className="mr-auto text-muted-foreground">
						Everyone in this workspace will see all past posts.
					</p>
				)}
				{changed && (
					<Button
						type="button"
						variant="ghost"
						disabled={saving}
						onClick={reset}
					>
						Cancel
					</Button>
				)}
				<Button type="submit" disabled={!changed} loading={saving}>
					Save changes
				</Button>
			</div>
		</form>
	);
}
