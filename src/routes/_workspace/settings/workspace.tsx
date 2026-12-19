import { useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Navigate, redirect } from "@tanstack/react-router";
import {
	SettingsGroup,
	SettingsLayout,
} from "#/components/settings/layout.tsx";
import { NameForm } from "#/components/settings/name-form.tsx";
import { PictureEditor } from "#/components/settings/picture-editor.tsx";
import { WorkspaceAccess } from "#/components/settings/workspace-access.tsx";
import { renameWorkspace, updateWorkspaceLogo } from "#/functions/workspace.ts";
import { workspaceAccessOptions } from "#/store/access.ts";
import { invalidateWorkspace, useWorkspace } from "#/store/workspace.ts";

export const Route = createFileRoute("/_workspace/settings/workspace")({
	loader: ({ context }) => {
		const { workspace } = context;
		if (!workspace.canManageWorkspace) throw redirect({ to: "/" });
		return context.queryClient.prefetchQuery(workspaceAccessOptions(workspace));
	},
	component: WorkspaceSettings,
	head: () => ({ meta: [{ title: "Workspace settings | TownSqr" }] }),
});

function WorkspaceSettings() {
	const workspace = useWorkspace();
	const client = useQueryClient();
	if (!workspace.canManageWorkspace) return <Navigate to="/" replace />;
	const refresh = () => invalidateWorkspace(client, workspace);
	return (
		<SettingsLayout title="Workspace">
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
		</SettingsLayout>
	);
}
