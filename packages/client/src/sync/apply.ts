import type { InfiniteData, QueryClient } from "@tanstack/react-query";
import type { Contact, DirectHistory } from "@townsqr/contract/direct-messages";
import type { Files } from "@townsqr/contract/files";
import type { WorkspaceId } from "@townsqr/contract/model";
import type { Feed, Post, TownStatus } from "@townsqr/contract/posts";
import type { Change } from "@townsqr/contract/sync";
import {
	insertNotification,
	updateNotifications,
	updatePreference,
} from "../notifications.ts";
import { workspaceKeys } from "../query-keys.ts";
import { refreshSession } from "../sessions.ts";

type Pages = InfiniteData<Feed>;
type Scope = { userId: string; workspaceId: WorkspaceId };

function townAfter(
	change: Extract<Change, { kind: "town.changed" }>,
): TownStatus {
	if (change.count) return { status: "live", count: change.count };
	if (change.summary) return { status: "ended", summary: change.summary };
	return { status: "ended" };
}

// What still has to be fetched after a change is patched into the cache.
export type FollowUp = "files" | "notifications" | "everything";

function updateFeeds(
	client: QueryClient,
	scope: Scope,
	update: (data: Pages, view: { channelId: unknown; postId: unknown }) => Pages,
) {
	const queryKey = workspaceKeys(scope.userId, scope.workspaceId).feed;
	for (const query of client.getQueryCache().findAll({ queryKey })) {
		const data = query.state.data as Pages | undefined;
		if (!data) continue;
		const [channelId, postId] = query.queryKey.slice(queryKey.length);
		const next = update(data, { channelId, postId });
		if (next !== data) client.setQueryData(query.queryKey, next);
	}
}

function mapPosts(
	client: QueryClient,
	scope: Scope,
	map: (post: Post) => Post | null,
) {
	updateFeeds(client, scope, (data) => ({
		...data,
		pages: data.pages.map((page) => ({
			...page,
			posts: page.posts.flatMap((post) => map(post) ?? []),
		})),
	}));
}

function insertPost(client: QueryClient, scope: Scope, post: Post) {
	updateFeeds(client, scope, (data, view) => {
		const pages = data.pages;
		if (pages.some((page) => page.posts.some((item) => item.id === post.id)))
			return data;
		const listsRoot =
			view.postId === undefined &&
			(view.channelId === null || view.channelId === post.channelId);
		const parent = post.parentId;
		let index = listsRoot ? 0 : -1;
		if (parent !== null)
			index = pages.findIndex((page) =>
				page.posts.some((item) => item.id === parent),
			);
		const page = pages[index];
		if (!page) return data;
		return {
			...data,
			pages: pages.map((item, i) =>
				i === index ? { ...page, posts: [...page.posts, post] } : item,
			),
		};
	});
}

function removeFiles(client: QueryClient, scope: Scope, removed: Set<string>) {
	const queryKey = workspaceKeys(scope.userId, scope.workspaceId).files;
	client.setQueryData<InfiniteData<Files>>(queryKey, (data) =>
		data?.pages.some((page) =>
			page.sources.some((item) => removed.has(item.id)),
		)
			? {
					...data,
					pages: data.pages.map((page) => ({
						...page,
						sources: page.sources.filter((item) => !removed.has(item.id)),
					})),
				}
			: data,
	);
}

function insertMessage(
	client: QueryClient,
	scope: Scope,
	change: Extract<Change, { kind: "dm.created" }>,
) {
	const keys = workspaceKeys(scope.userId, scope.workspaceId);
	const message = {
		...change.message,
		createdAt: new Date(change.message.createdAt),
	};
	client.setQueryData<DirectHistory>(
		[...keys.dms, "conversation", change.peerId],
		(history) =>
			history && !history.messages.some((item) => item.id === message.id)
				? { ...history, messages: [...history.messages, message] }
				: history,
	);
	client.setQueryData<Contact[]>([...keys.dms, "inbox"], (contacts) =>
		contacts?.map((contact) =>
			contact.memberId === change.peerId &&
			(!contact.latest || contact.latest.id < message.id)
				? {
						...contact,
						latest: {
							id: message.id,
							mine: message.mine,
							preview: Array.from(message.body).slice(0, 100).join(""),
							createdAt: message.createdAt,
						},
					}
				: contact,
		),
	);
}

export function applyChange(
	client: QueryClient,
	scope: Scope,
	change: Change,
): FollowUp[] {
	switch (change.kind) {
		case "post.created":
			insertPost(client, scope, {
				...change.post,
				createdAt: new Date(change.post.createdAt),
			});
			return change.post.attachments.length ? ["files"] : [];
		case "post.edited":
			mapPosts(client, scope, (post) =>
				post.id === change.postId
					? {
							...post,
							body: change.body,
							mentions: change.mentions,
							editedAt: new Date(change.editedAt),
						}
					: post,
			);
			return ["notifications"];
		case "post.deleted": {
			const removed = new Set(change.removed);
			removeFiles(client, scope, new Set([...change.removed, change.postId]));
			mapPosts(client, scope, (post) => {
				if (removed.has(post.id)) return null;
				if (post.id !== change.postId) return post;
				const {
					authorImage: _image,
					authorMemberId: _member,
					authorAgent: _agent,
					editedAt: _edited,
					...rest
				} = post;
				return {
					...rest,
					body: null,
					authorName: "",
					attachments: [],
					mentions: [],
					reactions: [],
					isAuthor: false,
					canDelete: false,
				};
			});
			return [];
		}
		case "reaction.changed":
			void client.invalidateQueries({
				queryKey: [
					...workspaceKeys(scope.userId, scope.workspaceId).reactors,
					change.postId,
					change.emoji,
				],
			});
			mapPosts(client, scope, (post) => {
				if (post.id !== change.postId) return post;
				const current = post.reactions.find((r) => r.emoji === change.emoji);
				const mine = change.mine ?? current?.mine ?? false;
				const others = post.reactions.filter((r) => r.emoji !== change.emoji);
				const reactions = change.count
					? [...others, { emoji: change.emoji, count: change.count, mine }]
					: others;
				return {
					...post,
					reactions: reactions.sort((a, b) => (a.emoji < b.emoji ? -1 : 1)),
				};
			});
			return [];
		case "town.changed":
			mapPosts(client, scope, (post) =>
				post.id === change.postId && post.town
					? {
							...post,
							town: townAfter(change),
						}
					: post,
			);
			return [];
		case "dm.created":
			insertMessage(client, scope, change);
			return [];
		case "notification.created":
			insertNotification(client, scope, change.notification, change.unread);
			return [];
		case "notifications.changed":
			updateNotifications(client, scope, change);
			return [];
		case "notification.preference":
			updatePreference(client, scope, {
				channelId: change.channelId,
				level: change.level,
			});
			return [];
		case "session.changed":
			refreshSession(client, scope, change.sessionId);
			return [];
		case "workspace.changed":
			return ["everything"];
	}
}
