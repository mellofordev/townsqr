import { FolderSimpleIcon } from "@phosphor-icons/react";
import { useInfiniteQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { FileGallery } from "#/components/file-gallery.tsx";
import { WorkspaceShell } from "#/components/shell.tsx";
import { Button } from "#/components/ui/button.tsx";
import { useRoom } from "#/hooks/use-room.ts";
import { knowledgeOptions } from "#/lib/knowledge.ts";

import { requireWorkspaceRoute } from "#/lib/route-guards.ts";

export const Route = createFileRoute("/files")({
	loader: requireWorkspaceRoute,
	component: FilesPage,
	head: () => ({ meta: [{ title: "Files | TownSqr" }] }),
});

function FilesPage() {
	const { workspace } = Route.useLoaderData();
	useRoom(workspace, null);
	const result = useInfiniteQuery(
		knowledgeOptions(workspace, { filesOnly: true }),
	);
	const sources = result.data?.pages.flatMap((page) => page.sources) ?? [];
	return (
		<WorkspaceShell
			workspace={workspace}
			section="files"
			title={
				<h1 className="truncate px-1 text-md font-medium sm:px-2">Files</h1>
			}
		>
			<section
				aria-label="Shared files"
				className="ui-scroller min-h-0 flex-1 overflow-y-auto overscroll-y-contain"
			>
				<div className="flex min-h-full flex-col gap-6 px-3 pt-3 pb-10 sm:px-5 sm:pt-4">
					{sources.length ? (
						<FileGallery workspaceId={workspace.id} sources={sources} />
					) : result.isPending ? (
						<p className="m-auto text-sm text-muted-foreground">
							Loading files…
						</p>
					) : result.isError ? (
						<Button
							variant="outline"
							className="m-auto"
							onClick={() => void result.refetch()}
						>
							Couldn’t load files. Try again
						</Button>
					) : (
						<div className="m-auto grid justify-items-center gap-2 px-4 text-center text-sm text-muted-foreground">
							<FolderSimpleIcon className="size-7" />
							<h2 className="text-body font-semibold text-foreground">
								No files yet
							</h2>
							<p>Attach a file to a post or reply to see it here.</p>
						</div>
					)}
					{result.hasNextPage && (
						<Button
							variant="secondary"
							className="mx-auto"
							disabled={result.isFetchingNextPage}
							onClick={() => void result.fetchNextPage()}
						>
							{result.isFetchNextPageError
								? "Try loading more files"
								: "Load more"}
						</Button>
					)}
				</div>
			</section>
		</WorkspaceShell>
	);
}
