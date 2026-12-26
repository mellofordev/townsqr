import {
	type InfiniteData,
	infiniteQueryOptions,
	type QueryClient,
	queryOptions,
} from "@tanstack/react-query";
import type { ChannelId, WorkspaceId } from "@townsqr/contract/model";
import type {
	ChannelPreference,
	Notification,
	NotificationId,
	NotificationPage,
} from "@townsqr/contract/notifications";
import { defaultNotificationLevel } from "@townsqr/contract/notifications";
import type { Workspace } from "@townsqr/contract/workspace";
import type { Api } from "./api.ts";
import { workspaceKeys } from "./query-keys.ts";

type Scope = { userId: string; workspaceId: WorkspaceId };
type Pages = InfiniteData<NotificationPage, NotificationId | null>;

const firstPage: NotificationId | null = null;

function listKey({ userId, workspaceId }: Scope) {
	return [...workspaceKeys(userId, workspaceId).notifications, "list"] as const;
}

function preferencesKey({ userId, workspaceId }: Scope) {
	return [
		...workspaceKeys(userId, workspaceId).notifications,
		"preferences",
	] as const;
}

const scopeOf = (workspace: Workspace) => ({
	userId: workspace.user.id,
	workspaceId: workspace.id,
});

// The sync stream keeps these current, and a reset invalidates them.
export function notificationsOptions(api: Api, workspace: Workspace) {
	return infiniteQueryOptions({
		queryKey: listKey(scopeOf(workspace)),
		queryFn: ({ pageParam }) =>
			api.notifications.list({
				organizationId: workspace.id,
				before: pageParam,
			}),
		initialPageParam: firstPage,
		getNextPageParam: (page) => page.before ?? undefined,
		staleTime: Number.POSITIVE_INFINITY,
	});
}

export function preferencesOptions(api: Api, workspace: Workspace) {
	return queryOptions({
		queryKey: preferencesKey(scopeOf(workspace)),
		queryFn: () =>
			api.notifications.preferences({ organizationId: workspace.id }),
		staleTime: Number.POSITIVE_INFINITY,
	});
}

export function channelLevel(
	preferences: readonly ChannelPreference[] | undefined,
	channelId: ChannelId,
) {
	return (
		preferences?.find((item) => item.channelId === channelId)?.level ??
		defaultNotificationLevel
	);
}

function updatePages(
	client: QueryClient,
	scope: Scope,
	update: (data: Pages) => Pages,
) {
	client.setQueryData<Pages>(listKey(scope), (data) =>
		data ? update(data) : data,
	);
}

export function insertNotification(
	client: QueryClient,
	scope: Scope,
	item: Notification,
	unread: number,
) {
	updatePages(client, scope, (data) => {
		const known = data.pages.some((page) =>
			page.items.some((entry) => entry.id === item.id),
		);
		return {
			...data,
			pages: data.pages.map((page, i) => ({
				...page,
				unread,
				items: i === 0 && !known ? [item, ...page.items] : page.items,
			})),
		};
	});
}

export function updateNotifications(
	client: QueryClient,
	scope: Scope,
	change: {
		read: NotificationId[] | "all";
		removed: NotificationId[];
		unread: number;
	},
) {
	const read = change.read === "all" ? null : new Set(change.read);
	const removed = new Set(change.removed);
	updatePages(client, scope, (data) => ({
		...data,
		pages: data.pages.map((page) => ({
			...page,
			unread: change.unread,
			items: page.items.flatMap((item) => {
				if (removed.has(item.id)) return [];
				if (item.read || (read && !read.has(item.id))) return [item];
				return [{ ...item, read: true }];
			}),
		})),
	}));
}

export function updatePreference(
	client: QueryClient,
	scope: Scope,
	preference: ChannelPreference,
) {
	client.setQueryData<ChannelPreference[]>(preferencesKey(scope), (current) => {
		if (!current) return current;
		const others = current.filter(
			(item) => item.channelId !== preference.channelId,
		);
		return preference.level === defaultNotificationLevel
			? others
			: [...others, preference];
	});
}
