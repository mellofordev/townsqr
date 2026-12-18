import type { QueryClient } from "@tanstack/react-query";
import { redirect } from "@tanstack/react-router";
import { authSessionQueryOptions } from "#/lib/auth-session.ts";
import { workspaceOptions } from "#/lib/workspace.ts";

type RouteRequest = { context: { queryClient: QueryClient } };

export async function requireSessionRoute({ context }: RouteRequest) {
	const user = await context.queryClient.fetchQuery(authSessionQueryOptions());
	if (!user) throw redirect({ to: "/login" });
	return user;
}

export async function requireWorkspaceRoute({ context }: RouteRequest) {
	const user = await requireSessionRoute({ context });
	const workspace = await context.queryClient.fetchQuery(
		workspaceOptions(user.id),
	);
	if (!workspace) throw redirect({ to: "/onboarding" });
	return { workspace };
}
