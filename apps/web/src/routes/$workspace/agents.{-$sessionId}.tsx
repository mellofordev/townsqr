import { createFileRoute, Link } from "@tanstack/react-router";
import { myAgentOptions } from "@townsqr/client/agents";
import { sessionOptions, sessionsOptions } from "@townsqr/client/sessions";
import { useState } from "react";
import { ArrowLeftIcon, NotePencilIcon } from "#/components/icons.tsx";
import { Button, buttonVariants } from "#/components/ui/button.tsx";
import {
	NewSession,
	useNextAgent,
	useNextProject,
} from "#/features/sessions/new-session.tsx";
import { CaffeineToggle, SessionInfo } from "#/features/sessions/pickers.tsx";
import { SessionList, untitled } from "#/features/sessions/session-list.tsx";
import { SessionMenu } from "#/features/sessions/session-menu.tsx";
import { SessionView } from "#/features/sessions/session-view.tsx";
import { useSessions, useWorkers } from "#/features/sessions/use-sessions.ts";
import { AgentsGate } from "#/features/upsell/agents-gate.tsx";
import { UpsellDialog } from "#/features/upsell/upsell-dialog.tsx";
import { useAgentsTour } from "#/features/upsell/use-agents-tour.ts";
import {
	useNavigationControls,
	WorkspacePanel,
} from "#/features/workspace/shell.tsx";
import { api } from "#/lib/api.ts";
import { cn } from "#/lib/utils.ts";
import { useWorkspace } from "#/store/workspace.ts";

// "new" opens the composer on a phone, where the list is a page of its own.
const fresh = "new";

export const Route = createFileRoute("/$workspace/agents/{-$sessionId}")({
	loader: async ({ context: { queryClient, workspace }, params }) => {
		const { sessionId } = params;
		await Promise.all([
			queryClient.prefetchQuery(sessionsOptions(api, workspace)),
			queryClient.prefetchQuery(myAgentOptions(api, workspace)),
			sessionId && sessionId !== fresh
				? queryClient.prefetchQuery(sessionOptions(api, workspace, sessionId))
				: null,
		]);
	},
	component: Sessions,
	head: () => ({ meta: [{ title: "Agents | TownSqr" }] }),
});

function Sessions() {
	const workspace = useWorkspace();
	const controls = useNavigationControls();
	const { sessionId } = Route.useParams();
	const sessions = useSessions(workspace);
	const { agents, isPending } = useWorkers(workspace);
	const open = sessionId && sessionId !== fresh ? sessionId : undefined;
	const current = sessions.data?.find((session) => session.id === open);
	const [chosen, setChosen] = useState<string>();
	const agent = useNextAgent(workspace, chosen);
	const project = useNextProject();
	const tour = useAgentsTour(agents.length > 0);

	// Without an agent or a past session, a list and a composer lead nowhere.
	if (!isPending && !agents.length && sessions.data?.length === 0)
		return (
			<WorkspacePanel
				title={<h1 className="truncate px-1 text-md font-medium">Agents</h1>}
			>
				<section className="mt-12 flex min-h-0 flex-1 flex-col overflow-y-auto">
					<AgentsGate workspace={workspace} />
				</section>
			</WorkspacePanel>
		);

	function renderList() {
		if (sessions.isPending)
			return (
				<p className="px-2 py-3 text-sm text-muted-foreground">
					Loading sessions…
				</p>
			);
		if (sessions.isError)
			return (
				<Button
					className="m-auto"
					variant="outline"
					onClick={() => void sessions.refetch()}
				>
					Couldn’t load sessions. Try again
				</Button>
			);
		return (
			<SessionList
				sessions={sessions.data}
				agents={agents}
				current={open}
				draft={!open && agent ? { agent, project } : undefined}
			/>
		);
	}

	return (
		<div className="flex min-h-0 flex-1">
			<UpsellDialog workspace={workspace} {...tour} />
			<aside
				aria-label="Sessions"
				className={cn(
					"flex min-h-0 w-full flex-col md:w-72 md:shrink-0 md:border-r",
					sessionId && "max-md:hidden",
				)}
			>
				<header className="flex h-12 shrink-0 items-center gap-1 px-2 md:h-(--panel-header)">
					{controls}
					<h1 className="truncate px-2 text-md font-medium">Agents</h1>
					<Link
						to="/$workspace/agents/{-$sessionId}"
						params={{ workspace: workspace.slug, sessionId: fresh }}
						aria-label="New session"
						title="New session"
						className={buttonVariants({
							variant: "ghost",
							size: "icon-sm",
							className: "ml-auto text-muted-foreground",
						})}
					>
						<NotePencilIcon />
					</Link>
				</header>
				<div className="flex min-h-0 flex-1 flex-col px-2 pb-2">
					{renderList()}
				</div>
			</aside>
			<div
				className={cn(
					"relative flex min-w-0 flex-1 flex-col",
					!sessionId && "max-md:hidden",
				)}
			>
				<WorkspacePanel
					leading={
						<>
							<Link
								to="/$workspace/agents/{-$sessionId}"
								params={{ workspace: workspace.slug }}
								aria-label="All sessions"
								className={buttonVariants({
									variant: "ghost",
									size: "icon-sm",
									className: "md:hidden",
								})}
							>
								<ArrowLeftIcon />
							</Link>
							<h2 className="min-w-0 truncate px-1 text-md font-medium">
								{open ? current?.title : untitled}
							</h2>
						</>
					}
					actions={
						<>
							<SessionInfo onTour={() => tour.onOpenChange(true)} />
							<CaffeineToggle />
							{current && (
								<SessionMenu
									key={current.id}
									workspace={workspace}
									session={current}
								/>
							)}
						</>
					}
				>
					<section className="mt-12 flex min-h-0 flex-1 flex-col">
						{open ? (
							<SessionView key={open} workspace={workspace} sessionId={open} />
						) : (
							<NewSession
								workspace={workspace}
								agent={agent}
								onAgentChange={setChosen}
							/>
						)}
					</section>
				</WorkspacePanel>
			</div>
		</div>
	);
}
