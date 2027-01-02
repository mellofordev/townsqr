import { createFileRoute } from "@tanstack/react-router";
import { myAgentOptions } from "@townsqr/client/agents";
import { AgentSettings } from "#/features/settings/agents.tsx";
import { SettingsLayout } from "#/features/settings/layout.tsx";
import { api } from "#/lib/api.ts";
import { useWorkspace } from "#/store/workspace.ts";

export const Route = createFileRoute("/$workspace/settings/agents")({
	loader: ({ context }) =>
		context.queryClient.prefetchQuery(myAgentOptions(api, context.workspace)),
	component: AgentsPage,
	head: () => ({ meta: [{ title: "Agents | TownSqr" }] }),
});

function AgentsPage() {
	const workspace = useWorkspace();
	return (
		<SettingsLayout title="Agents">
			<AgentSettings key={workspace.id} workspace={workspace} />
		</SettingsLayout>
	);
}
