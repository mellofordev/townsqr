import { type InfiniteData, QueryClient } from "@tanstack/react-query";
import { channelId, postId, workspaceId } from "@townsqr/contract/model";
import {
	type ChannelPreference,
	type Notification,
	type NotificationPage,
	notificationId,
} from "@townsqr/contract/notifications";
import { expect, test } from "vitest";
import { workspaceKeys } from "../src/query-keys.ts";
import { applyChange } from "../src/sync/apply.ts";

const scope = { userId: "user", workspaceId: workspaceId.parse("studio") };
const general = channelId.parse("general");
const keys = workspaceKeys(scope.userId, scope.workspaceId).notifications;
const listKey = [...keys, "list"];
const preferencesKey = [...keys, "preferences"];
const id = (n: number) =>
	notificationId.parse(
		`0190a000-0000-7000-8000-${String(n).padStart(12, "0")}`,
	);

function item(n: number, read = false): Notification {
	return {
		id: id(n),
		kind: "mention",
		actor: { memberId: "ada", name: "Ada" },
		channelId: general,
		postId: postId.parse(
			`0190a000-0000-7000-9000-${String(n).padStart(12, "0")}`,
		),
		rootId: null,
		preview: `hello ${n}`,
		createdAt: n,
		read,
	};
}

function cached(pages: NotificationPage[]) {
	const client = new QueryClient();
	client.setQueryData<InfiniteData<NotificationPage>>(listKey, {
		pages,
		pageParams: pages.map(() => null),
	});
	const data = () =>
		client.getQueryData<InfiniteData<NotificationPage>>(listKey)?.pages;
	return { client, data };
}

test("a new notification goes to the top of the first page once", () => {
	const { client, data } = cached([
		{ items: [item(2)], before: id(2), unread: 1 },
		{ items: [item(1, true)], before: null, unread: 1 },
	]);
	const change = {
		kind: "notification.created",
		notification: item(3),
		unread: 2,
	} as const;
	expect(applyChange(client, scope, change)).toEqual([]);
	applyChange(client, scope, change);
	expect(data()?.map((page) => page.items.map((entry) => entry.id))).toEqual([
		[id(3), id(2)],
		[id(1)],
	]);
	expect(data()?.map((page) => page.unread)).toEqual([2, 2]);
});

test("read and removed notifications update every page", () => {
	const { client, data } = cached([
		{ items: [item(3), item(2)], before: id(2), unread: 3 },
		{ items: [item(1)], before: null, unread: 3 },
	]);
	applyChange(client, scope, {
		kind: "notifications.changed",
		read: [id(1)],
		removed: [id(3)],
		unread: 1,
	});
	expect(
		data()?.map((page) => page.items.map(({ id, read }) => ({ id, read }))),
	).toEqual([[{ id: id(2), read: false }], [{ id: id(1), read: true }]]);
	expect(data()?.[0]?.unread).toBe(1);
	applyChange(client, scope, {
		kind: "notifications.changed",
		read: "all",
		removed: [],
		unread: 0,
	});
	expect(
		data()?.flatMap((page) => page.items.map((entry) => entry.read)),
	).toEqual([true, true]);
});

test("preference changes keep only non-default levels", () => {
	const client = new QueryClient();
	client.setQueryData<ChannelPreference[]>(preferencesKey, []);
	applyChange(client, scope, {
		kind: "notification.preference",
		channelId: general,
		level: "all",
	});
	expect(client.getQueryData(preferencesKey)).toEqual([
		{ channelId: general, level: "all" },
	]);
	applyChange(client, scope, {
		kind: "notification.preference",
		channelId: general,
		level: "mentions",
	});
	expect(client.getQueryData(preferencesKey)).toEqual([]);
});
