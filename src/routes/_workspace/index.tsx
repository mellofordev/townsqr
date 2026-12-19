import { createFileRoute } from "@tanstack/react-router";
import { Feed } from "#/components/feed/feed.tsx";
import {
	FeedActions,
	PostBreadcrumb,
	useFeedControls,
} from "#/components/feed/feed-actions.tsx";
import { WorkspacePanel } from "#/components/workspace/shell.tsx";
import { preloadFeed } from "#/store/feed.ts";
import { useWorkspace } from "#/store/workspace.ts";
import { postSearch } from "#/types/posts.ts";

export const Route = createFileRoute("/_workspace/")({
	validateSearch: postSearch,
	loaderDeps: ({ search }) => ({ post: search.post }),
	loader: ({ context, deps }) =>
		preloadFeed(context.queryClient, {
			workspace: context.workspace,
			channel: null,
			postId: deps.post,
		}),
	component: FeedPage,
	head: () => ({ meta: [{ title: "Feed | TownSqr" }] }),
});

function FeedPage() {
	const workspace = useWorkspace();
	const controls = useFeedControls();
	const { post } = Route.useSearch();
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
		</WorkspacePanel>
	);
}
