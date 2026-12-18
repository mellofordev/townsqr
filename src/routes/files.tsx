import { FolderSimpleIcon } from "@phosphor-icons/react";
import { createFileRoute } from "@tanstack/react-router";
import { ComingSoon, WorkspaceShell } from "#/components/shell.tsx";
import { requireWorkspaceRoute } from "#/lib/route-guards.ts";

export const Route = createFileRoute("/files")({
	loader: requireWorkspaceRoute,
	component: FilesPage,
	head: () => ({ meta: [{ title: "Files | TownSqr" }] }),
});

function FilesPage() {
	return (
		<WorkspaceShell
			workspace={Route.useLoaderData()}
			section="files"
			title={<h1 className="truncate px-1 text-md font-medium">Files</h1>}
		>
			<ComingSoon
				icon={<FolderSimpleIcon />}
				title="File sharing is on the way"
			>
				Files shared across your workspace will be collected here.
			</ComingSoon>
		</WorkspaceShell>
	);
}
