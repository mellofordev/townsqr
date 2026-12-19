import { createFileRoute, Outlet, useParams } from "@tanstack/react-router";
import { Feed } from "#/components/feed/feed.tsx";
import {
	FeedActions,
	PostBreadcrumb,
	useFeedControls,
} from "#/components/feed/feed-actions.tsx";
import { WorkspacePanel } from "#/components/workspace/shell.tsx";
import { useWorkspace } from "#/store/workspace.ts";

// The list and an open post share this page, so the panel, composer and
// display settings stay mounted while a post opens and closes.
export const Route = createFileRoute("/$workspace/_feed")({
	component: FeedPage,
	head: () => ({ meta: [{ title: "Feed | TownSqr" }] }),
});

function FeedPage() {
	const workspace = useWorkspace();
	const controls = useFeedControls();
	const post = useParams({ strict: false, select: (params) => params.postId });
	return (
		<WorkspacePanel
			leading={post && <PostBreadcrumb channel={null} />}
			title={<h1 className="truncate px-1 text-md font-medium">Feed</h1>}
			actions={
				<FeedActions
					workspace={workspace}
					channel={null}
					postId={post}
					controls={controls}
				/>
			}
		>
			<Feed
				workspace={workspace}
				channel={null}
				postId={post}
				viewport={controls.viewport}
				display={controls.display}
				onNewPost={controls.newPost}
			/>
			<Outlet />
		</WorkspacePanel>
	);
}
