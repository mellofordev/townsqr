import { ChatCircleDotsIcon } from "@phosphor-icons/react";
import { createFileRoute } from "@tanstack/react-router";
import { ComingSoon, WorkspaceShell } from "#/components/shell.tsx";
import { requireWorkspaceRoute } from "#/lib/route-guards.ts";

export const Route = createFileRoute("/chat/dm/")({
	loader: requireWorkspaceRoute,
	component: DirectMessages,
	head: () => ({ meta: [{ title: "Direct messages | TownSqr" }] }),
});

function DirectMessages() {
	const workspace = Route.useLoaderData();
	return (
		<WorkspaceShell
			workspace={workspace}
			section="dms"
			sidebar={() => (
				<nav
					aria-label="Direct messages"
					className="flex h-full min-h-0 flex-col px-2 pb-2"
				>
					<div className="mb-2 flex h-14 shrink-0 items-center pl-2">
						<h2 className="truncate text-[15px] font-semibold tracking-[-0.01em]">
							Direct messages
						</h2>
					</div>
					<p className="px-2 text-sm text-muted-foreground">
						Your conversations will show up here.
					</p>
				</nav>
			)}
			title={
				<h1 className="truncate px-1 text-md font-medium">Direct messages</h1>
			}
		>
			<ComingSoon
				icon={<ChatCircleDotsIcon />}
				title="Direct messages are on the way"
			>
				Message teammates one-on-one, outside of channels.
			</ComingSoon>
		</WorkspaceShell>
	);
}
