import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { refreshSession } from "@townsqr/client/sessions";
import type { Workspace } from "@townsqr/contract/workspace";
import { useState } from "react";
import { toast } from "sonner";
import { AgentsGate } from "#/features/upsell/agents-gate.tsx";
import { UpsellDialog } from "#/features/upsell/upsell-dialog.tsx";
import { api } from "#/lib/api.ts";
import { usePresence } from "#/store/presence.ts";
import { AccessPicker, AgentPicker, ProjectPicker } from "./pickers.tsx";
import { type Message, SessionComposer } from "./session-composer.tsx";
import {
	useProjects,
	useSessionSetup,
	useSessions,
	useWorkers,
	type Worker,
} from "./use-sessions.ts";

// The agent picked for the next session, or the one used last.
export function useNextAgent(workspace: Workspace, chosen?: string) {
	const { agents } = useWorkers(workspace);
	const { data: sessions } = useSessions(workspace);
	const wanted = chosen ?? sessions?.[0]?.agentId;
	return agents.find((item) => item.memberId === wanted) ?? agents[0];
}

export function useNextProject() {
	const { projects } = useProjects();
	const { setup } = useSessionSetup(null);
	return projects.find(({ path }) => path === setup.project)?.name ?? null;
}

export function NewSession({
	workspace,
	agent,
	onAgentChange,
}: {
	workspace: Workspace;
	agent?: Worker;
	onAgentChange: (agentId: string) => void;
}) {
	const { agents, isPending } = useWorkers(workspace);
	if (isPending) return null;
	if (!agent) return <AgentsGate workspace={workspace} />;
	return (
		<Start
			workspace={workspace}
			agents={agents}
			agent={agent}
			onAgentChange={onAgentChange}
		/>
	);
}

function Start({
	workspace,
	agents,
	agent,
	onAgentChange,
}: {
	workspace: Workspace;
	agents: readonly Worker[];
	agent: Worker;
	onAgentChange: (agentId: string) => void;
}) {
	const client = useQueryClient();
	const navigate = useNavigate();
	const project = useNextProject();
	const { ready, setup, change } = useSessionSetup(null);
	const offline = usePresence(agent.memberId).availability === "offline";
	const [offering, setOffering] = useState(false);

	async function start(message: Message) {
		const sessionId = crypto.randomUUID();
		try {
			// The computer learns the project first, so work can't start elsewhere.
			await window.townsqrDesktop?.saveSessionSetup(sessionId, setup);
			await api.sessions.start({
				organizationId: workspace.id,
				sessionId,
				agentId: agent.memberId,
				project,
				...message,
			});
		} catch {
			toast.error("Could not start this session. Your draft is still here.");
			return false;
		}
		const scope = { userId: workspace.user.id, workspaceId: workspace.id };
		refreshSession(client, scope, sessionId);
		await navigate({
			to: "/$workspace/agents/{-$sessionId}",
			params: { workspace: workspace.slug, sessionId },
		});
		return true;
	}

	return (
		<div className="m-auto w-full max-w-2xl px-4 pb-[12vh]">
			<h2 className="mb-5 text-center text-2xl font-semibold tracking-[-0.02em] text-balance">
				What should {agent.name} work on?
			</h2>
			<SessionComposer
				workspace={workspace}
				agents={agents}
				disabled={!ready}
				placeholder="Describe a task. Tag another agent with @"
				onSend={start}
				tools={
					<>
						<AgentPicker
							agents={agents}
							value={agent}
							onChange={onAgentChange}
						/>
						<ProjectPicker
							value={setup.project}
							known={null}
							onChange={(project) =>
								change({ ...setup, project: project?.path ?? null })
							}
						/>
						<AccessPicker
							value={setup.access}
							onChange={(access) => change({ ...setup, access })}
						/>
					</>
				}
			/>
			{offline && (
				<p className="mt-4 text-center text-sm text-pretty text-muted-foreground">
					{agent.name} starts when TownSqr is open on your computer.{" "}
					{!window.townsqrDesktop && (
						<button
							type="button"
							onClick={() => setOffering(true)}
							className="rounded-sm font-medium text-foreground underline-offset-2 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring/50"
						>
							Get the app
						</button>
					)}
				</p>
			)}
			<UpsellDialog
				workspace={workspace}
				open={offering}
				onOpenChange={setOffering}
			/>
		</div>
	);
}
