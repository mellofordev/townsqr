import type { QueryClient } from "@tanstack/react-query";
import { redirect } from "@tanstack/react-router";
import { sessionOptions } from "@townsqr/client/session";
import { workspaceListOptions } from "@townsqr/client/workspace";
import { api } from "#/lib/api.ts";

type RouteRequest = { context: { queryClient: QueryClient } };

export async function requireSessionRoute({ context }: RouteRequest) {
	const user = await context.queryClient.fetchQuery(sessionOptions(api));
	if (!user) throw redirect({ to: "/login" });
	return user;
}

export async function defaultWorkspace({ context }: RouteRequest) {
	const user = await requireSessionRoute({ context });
	const { defaultSlug } = await context.queryClient.fetchQuery(
		workspaceListOptions(api, user.id),
	);
	return defaultSlug;
}
