import { FolderSimpleIcon } from "@phosphor-icons/react";
import { useInfiniteQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { FileGallery } from "#/components/media/file-gallery.tsx";
import { Button } from "#/components/ui/button.tsx";
import { WorkspaceShell } from "#/components/workspace/shell.tsx";
import { knowledgeOptions } from "#/store/knowledge.ts";
import { useWorkspace } from "#/store/workspace.ts";

export const Route = createFileRoute("/_workspace/files")({
	component: FilesPage,
	head: () => ({ meta: [{ title: "Files | TownSqr" }] }),
});

function FilesPage() {
	const workspace = useWorkspace();

	const result = useInfiniteQuery(
		knowledgeOptions(workspace, { filesOnly: true }),
	);
	const channels = new Set(workspace.channels.map((channel) => channel.id));
	const sources =
		result.data?.pages
			.flatMap((page) => page.sources)
			.filter((source) => channels.has(source.inChannel.id)) ?? [];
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
