import type { QueryClient } from "@tanstack/react-query";
import { redirect } from "@tanstack/react-router";
import { authSessionQueryOptions } from "#/lib/auth-session.ts";
import { workspaceOptions } from "#/lib/workspace.ts";

export async function requireSessionRoute({
	context,
}: {
	context: { queryClient: QueryClient };
}) {
	const user = await context.queryClient.fetchQuery(authSessionQueryOptions());
	if (!user) throw redirect({ to: "/login" });
	return user;
}

export async function requireWorkspaceRoute({
	context,
}: {
	context: { queryClient: QueryClient };
}) {
	const user = await requireSessionRoute({ context });
	const workspace = await context.queryClient.fetchQuery(
		workspaceOptions(user.id),
	);
	if (!workspace) throw redirect({ to: "/onboarding" });
	return workspace;
}
