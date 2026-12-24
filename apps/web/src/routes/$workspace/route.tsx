import { useQuery } from "@tanstack/react-query";
import {
	createFileRoute,
	Navigate,
	Outlet,
	redirect,
	useMatches,
} from "@tanstack/react-router";
import { isWorkspaceGone, workspaceOptions } from "@townsqr/client/workspace";
import type { Workspace } from "@townsqr/contract/workspace";
import { DirectNavigation } from "#/features/dm/contact-list.tsx";
import { SettingsNavigation } from "#/features/settings/layout.tsx";
import { CallContext, useCall } from "#/features/town/use-call.ts";
import { Navigation } from "#/features/workspace/navigation.tsx";
import { type Section, WorkspaceShell } from "#/features/workspace/shell.tsx";
import { api } from "#/lib/api.ts";
import { requireSessionRoute } from "#/lib/route-guards.ts";
import { LiveTownContext, useRoom } from "#/store/room.ts";
import { WorkspaceContext } from "#/store/workspace.ts";

export const Route = createFileRoute("/$workspace")({
	beforeLoad: async ({ context, params }) => {
		const user = await requireSessionRoute({ context });
		try {
			const workspace = await context.queryClient.fetchQuery(
				workspaceOptions(api, user.id, params.workspace),
			);
			return { workspace };
		} catch (error) {
			if (isWorkspaceGone(error)) throw redirect({ to: "/" });
			throw error;
		}
	},
	component: WorkspaceLayout,
});

function WorkspaceLayout() {
	const { workspace: initial } = Route.useRouteContext();
	const { data: workspace, error } = useQuery({
		...workspaceOptions(api, initial.user.id, initial.slug),
		initialData: initial,
	});
	if (isWorkspaceGone(error)) return <Navigate to="/" replace />;
	return (
		<WorkspaceSession
			key={JSON.stringify([workspace.user.id, workspace.id])}
			workspace={workspace}
		/>
	);
}

const sidebars = {
	home: Navigation,
	files: Navigation,
	dms: DirectNavigation,
	settings: SettingsNavigation,
};

function WorkspaceSession({ workspace }: { workspace: Workspace }) {
	const section = useMatches({
		select: (matches): Section => {
			const id = matches.at(-1)?.routeId;
			if (id === "/$workspace/dm/{-$memberId}") return "dms";
			if (id === "/$workspace/files") return "files";
			if (id?.startsWith("/$workspace/settings/")) return "settings";
			return "home";
		},
	});
	const channelId = useMatches({
		select: (matches) =>
			matches.find(
				(match) => match.routeId === "/$workspace/channels/$channelSlug",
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
					<WorkspaceShell
						workspace={workspace}
						section={section}
						sidebar={sidebars[section]}
					>
						<Outlet />
					</WorkspaceShell>
				</LiveTownContext>
			</CallContext>
		</WorkspaceContext>
	);
}
