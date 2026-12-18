import { createFileRoute } from "@tanstack/react-router";
import { WorkspacePage } from "#/components/workspace.tsx";
import { requireWorkspaceRoute } from "#/lib/route-guards.ts";
import { postSearch } from "#/types/model.ts";

export const Route = createFileRoute("/")({
	validateSearch: postSearch,
	loader: requireWorkspaceRoute,
	component: FeedPage,
	head: () => ({ meta: [{ title: "Feed | TownSqr" }] }),
});

function FeedPage() {
	return (
		<WorkspacePage
			postId={Route.useSearch().post}
			workspace={Route.useLoaderData().workspace}
			channel={null}
		/>
	);
}
