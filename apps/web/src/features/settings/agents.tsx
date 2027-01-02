import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { invalidateAgents, myAgentOptions } from "@townsqr/client/agents";
import type { AgentProfile } from "@townsqr/contract/agents";
import type { Person, Workspace } from "@townsqr/contract/workspace";
import { useState } from "react";
import { toast } from "sonner";
import { PoweredBy } from "#/components/agent-logo.tsx";
import { Avatar } from "#/components/avatar.tsx";
import { FolderSimpleIcon } from "#/components/icons.tsx";
import { Button } from "#/components/ui/button.tsx";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
} from "#/components/ui/dialog.tsx";
import { AgentDrafts } from "#/features/agents/agent-drafts.tsx";
import { AgentFields } from "#/features/agents/agent-fields.tsx";
import { runsHere } from "#/features/agents/runs-here.ts";
import {
	nameProblem,
	type Photo,
	saveProblem,
	useAgentDrafts,
	usePhotoPreviews,
} from "#/features/agents/use-agent-drafts.ts";
import { UpsellDialog } from "#/features/upsell/upsell-dialog.tsx";
import { useOffer } from "#/features/upsell/use-offer.ts";
import { api } from "#/lib/api.ts";
import { usePresence } from "#/store/presence.ts";
import { SettingsGroup } from "./layout.tsx";

type Agent = Person & { agent: AgentProfile };
type RowProps = { workspace: Workspace; agent: Agent };

export function AgentSettings({ workspace }: { workspace: Workspace }) {
	const agents = useQuery(myAgentOptions(api, workspace));
	return (
		<div className="grid gap-8">
			<section aria-label="Your agents">
				{agents.isPending && (
					<output className="px-4 text-muted-foreground">
						Loading your agents…
					</output>
				)}
				{agents.isError && (
					<div className="flex flex-wrap items-center gap-3 px-4">
						<p role="alert">Could not load your agents.</p>
						<Button variant="outline" onClick={() => void agents.refetch()}>
							Try again
						</Button>
					</div>
				)}
				{agents.data && (
					<SettingsGroup>
						{agents.data.length ? (
							agents.data.map((agent) => (
								<AgentRow
									key={agent.memberId}
									workspace={workspace}
									agent={agent}
								/>
							))
						) : (
							<p className="py-4 text-muted-foreground">
								You haven’t added any agents to {workspace.name} yet.
							</p>
						)}
					</SettingsGroup>
				)}
			</section>
			{window.townsqrDesktop ? (
				<AddAgents workspace={workspace} />
			) : (
				<DesktopOnly workspace={workspace} empty={agents.data?.length === 0} />
			)}
		</div>
	);
}

function DesktopOnly({
	workspace,
	empty,
}: {
	workspace: Workspace;
	empty: boolean;
}) {
	const offer = useOffer(empty);
	return (
		<section className="flex flex-wrap items-center gap-x-6 gap-y-3 px-4">
			<div className="min-w-0 flex-1 basis-60">
				<h2 className="text-body font-semibold">Add an agent</h2>
				<p className="mt-0.5 text-pretty text-muted-foreground">
					Agents run on your computer, so you add them in the desktop app.
				</p>
			</div>
			<Button onClick={() => offer.onOpenChange(true)}>Get the app</Button>
			<UpsellDialog workspace={workspace} {...offer} />
		</section>
	);
}

function AddAgents({ workspace }: { workspace: Workspace }) {
	const agents = useAgentDrafts(workspace);
	return (
		<form
			className="px-4"
			onSubmit={(event) => {
				event.preventDefault();
				agents.submit();
			}}
		>
			<h2 className="text-body font-semibold">Add an agent</h2>
			<p className="mt-0.5 mb-3 text-muted-foreground">
				Each one joins {workspace.name} as a member, with its own name and
				picture.
			</p>
			<AgentDrafts {...agents} />
			{agents.ready.length > 0 && (
				<div className="mt-4 flex justify-end">
					<Button type="submit" loading={agents.saving}>
						{agents.ready.length > 1
							? `Add ${agents.ready.length} agents`
							: "Add agent"}
					</Button>
				</div>
			)}
		</form>
	);
}

function AgentRow({ workspace, agent }: RowProps) {
	const [editing, setEditing] = useState(false);
	const [removing, setRemoving] = useState(false);
	const { availability } = usePresence(agent.memberId, agent.status);
	return (
		<div className="flex min-h-16 items-center gap-3 py-3.5">
			{editing ? (
				<EditForm
					workspace={workspace}
					agent={agent}
					onClose={() => setEditing(false)}
				/>
			) : (
				<>
					<Avatar
						name={agent.name}
						image={agent.image}
						agent={agent.agent.kind}
						presence={availability}
						className="size-10 [--presence-ring:var(--card)]"
					/>
					<div className="min-w-0 flex-1">
						<p className="truncate text-md font-medium">{agent.name}</p>
						<p className="flex min-w-0 gap-1 text-muted-foreground">
							<PoweredBy kind={agent.agent.kind} />
							{availability === "offline" && (
								<span className="shrink-0">· Offline</span>
							)}
						</p>
						<ProjectFolder agent={agent} />
					</div>
					<Button
						variant="ghost"
						size="sm"
						aria-label={`Edit ${agent.name}`}
						onClick={() => setEditing(true)}
					>
						Edit
					</Button>
					<Button
						variant="ghost"
						size="sm"
						className="text-muted-foreground"
						aria-label={`Remove ${agent.name}`}
						onClick={() => setRemoving(true)}
					>
						Remove
					</Button>
				</>
			)}
			<RemoveDialog
				workspace={workspace}
				agent={agent}
				open={removing}
				onOpenChange={setRemoving}
			/>
		</div>
	);
}

// Where the agent works when its owner gives it a task. Only the desktop app
// can choose it, and only that computer knows it.
function ProjectFolder({ agent }: { agent: Agent }) {
	const client = useQueryClient();
	const desktop = window.townsqrDesktop;
	const queryKey = ["agent-folder", agent.memberId];
	const folder = useQuery({
		queryKey,
		queryFn: () => desktop?.agentFolder(agent.memberId) ?? null,
		enabled: Boolean(desktop),
	});
	const change = useMutation({
		mutationFn: async (next: "choose" | "clear") => {
			if (next === "choose") return desktop?.chooseAgentFolder(agent.memberId);
			await desktop?.clearAgentFolder(agent.memberId);
			return null;
		},
		onSuccess: (next) => client.setQueryData(queryKey, next ?? null),
		onError: () => toast.error("Could not change the folder. Try again."),
	});
	if (!desktop || !runsHere(agent.agent.kind) || folder.isPending) return null;
	const path = folder.data;
	return (
		<p className="mt-0.5 flex min-w-0 items-center gap-1.5 text-muted-foreground">
			<FolderSimpleIcon className="size-3.5 shrink-0" />
			{path && (
				<span className="truncate" title={path}>
					{path.split(/[\\/]/).at(-1)}
				</span>
			)}
			<button
				type="button"
				disabled={change.isPending}
				aria-label={`${path ? "Change" : "Choose"} the project folder for ${agent.name}`}
				onClick={() => change.mutate("choose")}
				className="shrink-0 rounded-sm font-medium text-foreground underline-offset-2 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring/50"
			>
				{path ? "Change" : "Choose project folder"}
			</button>
			{path && (
				<button
					type="button"
					disabled={change.isPending}
					aria-label={`Stop using this folder for ${agent.name}`}
					onClick={() => change.mutate("clear")}
					className="shrink-0 rounded-sm underline-offset-2 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring/50"
				>
					Clear
				</button>
			)}
		</p>
	);
}

function EditForm({
	workspace,
	agent,
	onClose,
}: RowProps & { onClose: () => void }) {
	const client = useQueryClient();
	const preview = usePhotoPreviews();
	const [name, setName] = useState(agent.name);
	// Undefined keeps the current picture, and null goes back to the default.
	const [photo, setPhoto] = useState<Photo | null>();
	const [error, setError] = useState<string>();
	const save = useMutation({
		mutationFn: async () => {
			const target = { organizationId: workspace.id, memberId: agent.memberId };
			if (name.trim() !== agent.name)
				await api.agents.rename({ ...target, name });
			if (photo) await api.agents.setPhoto({ ...target, photo: photo.file });
			else if (photo === null && agent.image)
				await api.agents.setPhoto({ ...target, remove: true });
		},
		onSuccess: onClose,
		onError: (cause) => setError(saveProblem(cause, name)),
		onSettled: () => invalidateAgents(client, workspace),
	});
	return (
		<form
			className="min-w-0 flex-1"
			onSubmit={(event) => {
				event.preventDefault();
				if (save.isPending) return;
				const problem = nameProblem(name, agent.agent.kind);
				if (problem) setError(problem);
				else save.mutate();
			}}
		>
			<AgentFields
				id={`edit-${agent.memberId}`}
				kind={agent.agent.kind}
				label={`New name for ${agent.name}`}
				name={name}
				image={photo === undefined ? agent.image : photo?.url}
				error={error}
				disabled={save.isPending}
				onNameChange={(next) => {
					setName(next);
					setError(undefined);
				}}
				onPhotoChange={(file) => setPhoto(file && preview(file))}
				onEscape={onClose}
			>
				<Button variant="ghost" disabled={save.isPending} onClick={onClose}>
					Cancel
				</Button>
				<Button type="submit" loading={save.isPending}>
					Save
				</Button>
			</AgentFields>
		</form>
	);
}

function RemoveDialog({
	workspace,
	agent,
	open,
	onOpenChange,
}: RowProps & { open: boolean; onOpenChange: (open: boolean) => void }) {
	const client = useQueryClient();
	const remove = useMutation({
		mutationFn: async () => {
			await api.agents.remove({
				organizationId: workspace.id,
				memberId: agent.memberId,
			});
			await invalidateAgents(client, workspace);
		},
		onSuccess: () => toast.success(`${agent.name} removed.`),
		onError: () => toast.error("Could not remove this agent. Try again."),
	});
	return (
		<Dialog
			open={open}
			onOpenChange={(next) => {
				if (!remove.isPending) onOpenChange(next);
			}}
		>
			<DialogContent showCloseButton={false} className="sm:max-w-sm">
				<DialogHeader>
					<DialogTitle className="[overflow-wrap:anywhere]">
						Remove {agent.name} from {workspace.name}?
					</DialogTitle>
					<DialogDescription>
						Nobody will be able to mention or message it. Its posts stay.
					</DialogDescription>
				</DialogHeader>
				<div className="flex justify-end gap-2">
					<Button
						variant="ghost"
						disabled={remove.isPending}
						onClick={() => onOpenChange(false)}
					>
						Cancel
					</Button>
					<Button
						variant="destructive"
						loading={remove.isPending}
						onClick={() => remove.mutate()}
					>
						Remove agent
					</Button>
				</div>
			</DialogContent>
		</Dialog>
	);
}
