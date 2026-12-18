import type { QueryClient } from "@tanstack/react-query";
import type { WorkspaceId } from "#/types/model.ts";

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
		knowledge: ["knowledge", userId],
		mentions: ["mentions", userId],
		access: ["channel-access", userId],
	} as const;
}

export function workspaceKeys(userId: string, workspaceId: WorkspaceId) {
	const keys = userKeys(userId);
	return {
		feed: [...keys.feed, workspaceId],
		dms: [...keys.dms, workspaceId],
		knowledge: [...keys.knowledge, workspaceId],
		mentions: [...keys.mentions, workspaceId],
		access: [...keys.access, workspaceId],
		workspaceAccess: [...keys.workspace, workspaceId, "access"],
	} as const;
}

export async function refreshDirectMessages(
	client: QueryClient,
	userId: string,
	workspaceId: WorkspaceId,
) {
	const queryKey = workspaceKeys(userId, workspaceId).dms;
	// A socket event can arrive while the initial read or a refresh is
	// in flight. Let it settle first so the update isn't folded into that read.
	const pending = client.getQueryCache().findAll({
		queryKey,
		type: "active",
		fetchStatus: "fetching",
	});
	if (pending.length)
		await Promise.allSettled(pending.map((query) => query.promise));
	await client.invalidateQueries({ queryKey }, { cancelRefetch: false });
}

// Both search and the file gallery read the same posts as the feed.
export function invalidatePosts(
	client: QueryClient,
	userId: string,
	workspaceId: WorkspaceId,
) {
	const keys = workspaceKeys(userId, workspaceId);
	return Promise.all([
		client.invalidateQueries({ queryKey: keys.feed }),
		client.invalidateQueries({ queryKey: keys.knowledge }),
	]);
}

export function invalidateProfile(client: QueryClient, userId: string) {
	return Promise.all(
		[sessionKey, ...Object.values(userKeys(userId))].map((queryKey) =>
			client.invalidateQueries({ queryKey }),
		),
	);
}
