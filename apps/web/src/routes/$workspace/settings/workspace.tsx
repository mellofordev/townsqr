import { useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Navigate, redirect } from "@tanstack/react-router";
import { workspaceAccessOptions } from "@townsqr/client/access";
import { invalidateWorkspace } from "@townsqr/client/workspace";
import { DeleteWorkspace } from "#/components/settings/danger-zone.tsx";
import {
	SettingsGroup,
	SettingsLayout,
} from "#/components/settings/layout.tsx";
import { NameForm } from "#/components/settings/name-form.tsx";
import { PictureEditor } from "#/components/settings/picture-editor.tsx";
import { WorkspaceAccess } from "#/components/settings/workspace-access.tsx";
import { api } from "#/lib/api.ts";
import { useWorkspace } from "#/store/workspace.ts";

export const Route = createFileRoute("/$workspace/settings/workspace")({
	loader: ({ context }) => {
		const { workspace } = context;
		if (!workspace.canManageWorkspace)
			throw redirect({
				to: "/$workspace",
				params: { workspace: workspace.slug },
			});
		return context.queryClient.prefetchQuery(
			workspaceAccessOptions(api, workspace),
		);
	},
	component: WorkspaceSettings,
	head: () => ({ meta: [{ title: "Workspace settings | TownSqr" }] }),
});

function WorkspaceSettings() {
	const workspace = useWorkspace();
	const client = useQueryClient();
	if (!workspace.canManageWorkspace)
		return (
			<Navigate
				to="/$workspace"
				params={{ workspace: workspace.slug }}
				replace
			/>
		);
	const refresh = () => invalidateWorkspace(client, workspace);
	return (
		<SettingsLayout title="Workspace">
			<SettingsGroup key={workspace.id}>
				<PictureEditor
					kind="logo"
					name={workspace.name}
					image={workspace.logo}
					onSave={async (image) => {
						await api.workspaces.setLogo(
							image
								? { organizationId: workspace.id, logo: image }
								: { organizationId: workspace.id, remove: true },
						);
						await refresh();
					}}
				/>
				<NameForm
					kind="workspace"
					value={workspace.name}
					onSave={async (name) => {
						await api.workspaces.rename({ organizationId: workspace.id, name });
						await refresh();
					}}
				/>
			</SettingsGroup>
			<WorkspaceAccess key={`access-${workspace.id}`} workspace={workspace} />
			<DeleteWorkspace key={`delete-${workspace.id}`} workspace={workspace} />
		</SettingsLayout>
	);
}
