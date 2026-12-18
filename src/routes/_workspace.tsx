import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Outlet, useMatches } from "@tanstack/react-router";
import { useEffect } from "react";
import { requireWorkspaceRoute } from "#/lib/route-guards.ts";
import { CallContext, useCall } from "#/store/call.ts";
import { LiveTownContext, useRoom } from "#/store/room.ts";
import { WorkspaceContext, workspaceOptions } from "#/store/workspace.ts";
import type { Workspace } from "#/types/workspace.ts";

export const Route = createFileRoute("/_workspace")({
	beforeLoad: requireWorkspaceRoute,
	component: WorkspaceLayout,
});

function WorkspaceLayout() {
	const { workspace: initial } = Route.useRouteContext();
	const { data: workspace } = useQuery({
		...workspaceOptions(initial.user.id),
		initialData: initial,
	});
	const changed =
		workspace?.id !== initial.id || workspace.user.id !== initial.user.id;
	// Switching in another tab can leave the current URL pointing at a different tenant.
	// Unmount all workspace state before resolving the new session and route.
	useEffect(() => {
		if (changed) window.location.replace("/");
	}, [changed]);
	if (!workspace || changed) return null;
	return (
		<WorkspaceSession
			key={JSON.stringify([workspace.user.id, workspace.id])}
			workspace={workspace}
		/>
	);
}

function WorkspaceSession({ workspace }: { workspace: Workspace }) {
	const channelId = useMatches({
		select: (matches) =>
			matches.find(
				(match) => match.routeId === "/_workspace/channels/$channelSlug",
			)?.loaderData?.channelId,
	});
	const channel =
		workspace.channels.find((item) => item.id === channelId) ?? null;
	const town = useRoom(workspace, channel);
	const call = useCall(workspace.id, workspace.user.id);
	return (
		<WorkspaceContext value={workspace}>
			<CallContext value={call}>
				<LiveTownContext value={town}>
					<Outlet />
				</LiveTownContext>
			</CallContext>
		</WorkspaceContext>
	);
}
