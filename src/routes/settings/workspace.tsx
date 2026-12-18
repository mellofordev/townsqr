import { useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Navigate, redirect } from "@tanstack/react-router";
import { PictureEditor } from "#/components/picture-editor.tsx";
import {
	NameForm,
	SettingsGroup,
	SettingsPage,
	useSettingsWorkspace,
} from "#/components/settings.tsx";
import { WorkspaceAccess } from "#/components/workspace-access.tsx";
import { renameWorkspace, updateWorkspaceLogo } from "#/functions/workspace.ts";
import { requireWorkspaceRoute } from "#/lib/route-guards.ts";
import { invalidateWorkspace } from "#/store/workspace.ts";

export const Route = createFileRoute("/settings/workspace")({
	loader: async ({ context }) => {
		const { workspace } = await requireWorkspaceRoute({ context });
		if (!workspace.canManageWorkspace) throw redirect({ to: "/" });
		return { workspace };
	},
	component: WorkspaceSettings,
	head: () => ({ meta: [{ title: "Workspace settings | TownSqr" }] }),
});

function WorkspaceSettings() {
	const workspace = useSettingsWorkspace(Route.useLoaderData().workspace);
	const client = useQueryClient();
	if (!workspace?.canManageWorkspace) return <Navigate to="/" replace />;
	const refresh = () => invalidateWorkspace(client, workspace);
	return (
		<SettingsPage title="Workspace" workspace={workspace}>
			<SettingsGroup key={workspace.id}>
				<PictureEditor
					kind="logo"
					name={workspace.name}
					image={workspace.logo}
					onSave={async (data) => {
						data.set("organizationId", workspace.id);
						await updateWorkspaceLogo({ data });
						await refresh();
					}}
				/>
				<NameForm
					kind="workspace"
					value={workspace.name}
					onSave={async (name) => {
						await renameWorkspace({
							data: { organizationId: workspace.id, name },
						});
						await refresh();
					}}
				/>
			</SettingsGroup>
			<WorkspaceAccess key={`access-${workspace.id}`} workspace={workspace} />
		</SettingsPage>
	);
}
