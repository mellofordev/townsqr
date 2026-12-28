import type { QueryClient, QueryKey } from "@tanstack/react-query";
import type { WorkspaceId } from "@townsqr/contract/model";

// Let a route preload survive until the destination mounts its query observer.
// Keep this short for private data. Live events can still invalidate it immediately.
export const routeQueryTiming = { staleTime: 5_000, gcTime: 5_000 };

export const providersKey = ["auth", "providers"] as const;
export const sessionKey = ["auth", "session"] as const;

// Keep the account and tenant prefixes in the same order for reads,
// optimistic updates and invalidation across all screens.
export function userKeys(userId: string) {
	return {
		account: ["account", userId],
		workspace: ["workspace", userId],
		feed: ["feed", userId],
		dms: ["dms", userId],
		ontology: ["ontology", userId],
		files: ["files", userId],
		mentions: ["mentions", userId],
		reactors: ["reactors", userId],
		notifications: ["notifications", userId],
		access: ["channel-access", userId],
	} as const;
}

export function workspaceKeys(userId: string, workspaceId: WorkspaceId) {
	const keys = userKeys(userId);
	return {
		feed: [...keys.feed, workspaceId],
		dms: [...keys.dms, workspaceId],
		ontology: [...keys.ontology, workspaceId],
		files: [...keys.files, workspaceId],
		mentions: [...keys.mentions, workspaceId],
		reactors: [...keys.reactors, workspaceId],
		notifications: [...keys.notifications, workspaceId],
		access: [...keys.access, workspaceId],
		workspaceAccess: [...keys.workspace, workspaceId, "access"],
	} as const;
}

async function refreshQueries(client: QueryClient, queryKey: QueryKey) {
	// Include in-flight route preloads, which have no observer yet. Otherwise
	// their response can overwrite an invalidation received during navigation.
	const pending = client.getQueryCache().findAll({
		queryKey,
		fetchStatus: "fetching",
	});
	if (pending.length)
		await Promise.allSettled(pending.map((query) => query.promise));
	await client.invalidateQueries({ queryKey }, { cancelRefetch: false });
}

export function refreshDirectMessages(
	client: QueryClient,
	userId: string,
	workspaceId: WorkspaceId,
) {
	return refreshQueries(client, workspaceKeys(userId, workspaceId).dms);
}

// The ontology and new gallery files are built from posts too indirectly to
// patch from a change. Only queries on screen refetch.
export function refreshOntology(
	client: QueryClient,
	userId: string,
	workspaceId: WorkspaceId,
) {
	return refreshQueries(client, workspaceKeys(userId, workspaceId).ontology);
}

export function refreshFiles(
	client: QueryClient,
	userId: string,
	workspaceId: WorkspaceId,
) {
	return refreshQueries(client, workspaceKeys(userId, workspaceId).files);
}

export function invalidatePosts(
	client: QueryClient,
	userId: string,
	workspaceId: WorkspaceId,
) {
	return Promise.all([
		refreshQueries(client, workspaceKeys(userId, workspaceId).feed),
		refreshOntology(client, userId, workspaceId),
		refreshFiles(client, userId, workspaceId),
	]);
}

export function invalidateProfile(client: QueryClient, userId: string) {
	return Promise.all(
		[sessionKey, ...Object.values(userKeys(userId))].map((queryKey) =>
			client.invalidateQueries({ queryKey }),
		),
	);
}
