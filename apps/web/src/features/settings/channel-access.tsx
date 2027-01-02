import { memberDetail } from "@townsqr/client/agents";
import type { ChannelAccessData as Access } from "@townsqr/contract/access";
import type { Channel, Workspace } from "@townsqr/contract/workspace";
import { useState } from "react";
import { Avatar } from "#/components/avatar.tsx";
import { LockSimpleIcon, UsersIcon } from "#/components/icons.tsx";
import { Button } from "#/components/ui/button.tsx";
import { Checkbox } from "#/components/ui/checkbox.tsx";
import { Input } from "#/components/ui/input.tsx";
import { RadioGroupItem } from "#/components/ui/radio-group.tsx";
import { useChannelAccess } from "#/features/settings/use-access.ts";
import { SettingsGroup } from "./layout.tsx";
import { MemberDetail } from "./member-detail.tsx";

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
	const { access, save } = useChannelAccess(workspace, channel);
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
	return (
		<AccessForm
			key={`${channel.id}-${access.data.restricted}`}
			access={access.data}
			save={save}
		/>
	);
}

type EditorProps = {
	access: Access;
	save: ReturnType<typeof useChannelAccess>["save"];
};

function useAccessDraft({ access, save }: EditorProps) {
	const [restricted, setRestricted] = useState(access.restricted);
	const [edits, setEdits] = useState(new Map<string, boolean>());
	const [filter, setFilter] = useState("");
	function reset() {
		setRestricted(access.restricted);
		setEdits(new Map());
	}
	// Overlay only deliberate changes on the latest roster from the server.
	const ids = new Set<string>();
	const grant: string[] = [];
	const revoke: string[] = [];
	for (const member of access.members) {
		if (member.automatic) continue;
		const selected = edits.get(member.id) ?? member.selected;
		if (selected) ids.add(member.id);
		if (selected !== member.selected)
			(selected ? grant : revoke).push(member.id);
	}
	const changed =
		restricted !== access.restricted ||
		(restricted && grant.length + revoke.length > 0);
	const count = access.members.filter(
		(m) => m.automatic || ids.has(m.id),
	).length;
	const matches = access.members.filter((m) =>
		`${m.name} ${memberDetail(m)}`
			.toLowerCase()
			.includes(filter.trim().toLowerCase()),
	);
	function selectMember(member: Access["members"][number], checked: boolean) {
		const next = new Map(edits);
		if (checked === member.selected) next.delete(member.id);
		else next.set(member.id, checked);
		setEdits(next);
	}
	function submit() {
		if (!changed || save.isPending) return;
		save.mutate(
			restricted
				? { wasRestricted: access.restricted, grant, revoke }
				: { restricted: false },
			{ onSuccess: reset },
		);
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
			setRestricted(restricted);
		},
		reset,
		saving: save.isPending,
	};
}

function AccessForm({ access, save }: EditorProps) {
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
	} = useAccessDraft({ access, save });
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
							<RadioGroupItem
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
									<Avatar name={m.name} image={m.image} agent={m.agent?.kind} />
									<span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
										<span className="block font-medium">{m.name}</span>
										<span className="block text-xs text-muted-foreground">
											<MemberDetail member={m} />
										</span>
									</span>
									{m.automatic && (
										<span className="text-xs text-muted-foreground capitalize">
											{m.role}
										</span>
									)}
									<Checkbox
										checked={m.automatic || ids.has(m.id)}
										disabled={m.automatic}
										onChange={(e) => selectMember(m, e.target.checked)}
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
