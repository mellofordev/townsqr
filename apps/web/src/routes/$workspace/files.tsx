import { FolderSimpleIcon } from "@phosphor-icons/react";
import { createFileRoute } from "@tanstack/react-router";
import { filesOptions } from "@townsqr/client/files";
import { Button } from "#/components/ui/button.tsx";
import { ScrollArea } from "#/components/ui/scroll-area.tsx";
import { FileGallery } from "#/features/files/file-gallery.tsx";
import { useFiles } from "#/features/files/use-files.ts";
import { WorkspacePanel } from "#/features/workspace/shell.tsx";
import { api } from "#/lib/api.ts";
import { useWorkspace } from "#/store/workspace.ts";

export const Route = createFileRoute("/$workspace/files")({
	loader: ({ context }) =>
		context.queryClient.prefetchInfiniteQuery(
			filesOptions(api, context.workspace),
		),
	component: FilesPage,
	head: () => ({ meta: [{ title: "Files | TownSqr" }] }),
});

function FilesPage() {
	const workspace = useWorkspace();

	const { result, sources } = useFiles(workspace);
	function renderFiles() {
		if (sources.length)
			return <FileGallery workspace={workspace} sources={sources} />;
		if (result.isPending)
			return (
				<p className="m-auto text-sm text-muted-foreground">Loading files…</p>
			);
		if (result.isError)
			return (
				<Button
					variant="outline"
					className="m-auto"
					onClick={() => void result.refetch()}
				>
					Couldn’t load files. Try again
				</Button>
			);
		return (
			<div className="m-auto grid justify-items-center gap-2 px-4 text-center text-sm text-muted-foreground">
				<FolderSimpleIcon className="size-7" />
				<h2 className="text-body font-semibold text-foreground">
					No files yet
				</h2>
				<p>Attach a file to a post or reply to see it here.</p>
			</div>
		);
	}

	return (
		<WorkspacePanel
			title={<h1 className="truncate px-1 text-md font-medium">Files</h1>}
		>
			<ScrollArea viewport={<section aria-label="Shared files" />}>
				<div className="flex min-h-full flex-col gap-6 px-3 pt-3 pb-10 sm:px-5 sm:pt-4">
					{renderFiles()}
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
			</ScrollArea>
		</WorkspacePanel>
	);
}
