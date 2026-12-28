import { type InfiniteData, QueryClient } from "@tanstack/react-query";
import type { FileSource, Files } from "@townsqr/contract/files";
import { channelId, postId, workspaceId } from "@townsqr/contract/model";
import type { Feed, Post } from "@townsqr/contract/posts";
import { expect, test } from "vitest";
import { workspaceKeys } from "../src/query-keys.ts";
import { applyChange } from "../src/sync/apply.ts";

const scope = { userId: "user", workspaceId: workspaceId.parse("studio") };
const general = channelId.parse("general");
const other = channelId.parse("other");
const id = (n: number) =>
	postId.parse(`0190a000-0000-7000-8000-${String(n).padStart(12, "0")}`);

function post(n: number, patch: Partial<Post> = {}): Post {
	return {
		id: id(n),
		channelId: general,
		parentId: null,
		body: `post ${n}`,
		attachments: [],
		mentions: [],
		isAuthor: false,
		canDelete: false,
		authorName: "Bea",
		createdAt: new Date(n),
		reactions: [],
		...patch,
	};
}

function feeds(posts: Post[]) {
	const client = new QueryClient();
	const prefix = workspaceKeys(scope.userId, scope.workspaceId).feed;
	const keys = {
		all: [...prefix, null, undefined],
		general: [...prefix, general, undefined],
		other: [...prefix, other, undefined],
		thread: [...prefix, null, id(1)],
	};
	for (const key of Object.values(keys))
		client.setQueryData<InfiniteData<Feed>>(key, {
			pages: [{ posts, before: null }],
			pageParams: [null],
		});
	const ids = (key: keyof typeof keys) =>
		client
			.getQueryData<InfiniteData<Feed>>(keys[key])
			?.pages.flatMap((page) => page.posts.map((item) => item.id));
	const find = (key: keyof typeof keys, n: number) =>
		client
			.getQueryData<InfiniteData<Feed>>(keys[key])
			?.pages.flatMap((page) => page.posts)
			.find((item) => item.id === id(n));
	return { client, ids, find };
}

const wire = (item: Post) => ({ ...item, createdAt: item.createdAt.getTime() });

test("a new post lands only in the feeds that list its channel or thread", () => {
	const { client, ids, find } = feeds([post(1)]);
	const created = { kind: "post.created" as const, post: wire(post(2)) };
	expect(applyChange(client, scope, created)).toEqual(["ontology"]);
	applyChange(client, scope, created);
	expect(ids("all")).toEqual([id(1), id(2)]);
	expect(ids("general")).toEqual([id(1), id(2)]);
	expect(ids("other")).toEqual([id(1)]);
	expect(ids("thread")).toEqual([id(1)]);
	expect(find("all", 2)?.createdAt).toEqual(new Date(2));

	applyChange(client, scope, {
		kind: "post.created",
		post: wire(post(3, { parentId: id(1) })),
	});
	expect(ids("thread")).toEqual([id(1), id(3)]);
	expect(ids("other")).toEqual([id(1), id(3)]);
});

test("deletes, reactions and Town counts patch posts in place", () => {
	const { client, ids, find } = feeds([
		post(1, { town: { status: "live", count: 1 } }),
		post(2, { parentId: id(1), canDelete: true }),
		post(3, {
			reactions: [{ emoji: "🎉", count: 2, mine: true }],
		}),
	]);
	applyChange(client, scope, {
		kind: "reaction.changed",
		postId: id(3),
		channelId: general,
		emoji: "🎉",
		count: 3,
	});
	applyChange(client, scope, {
		kind: "reaction.changed",
		postId: id(3),
		channelId: general,
		emoji: "👍",
		count: 1,
		mine: true,
	});
	expect(find("all", 3)?.reactions).toEqual([
		{ emoji: "🎉", count: 3, mine: true },
		{ emoji: "👍", count: 1, mine: true },
	]);
	applyChange(client, scope, {
		kind: "reaction.changed",
		postId: id(3),
		channelId: general,
		emoji: "🎉",
		count: 0,
		mine: false,
	});
	expect(find("all", 3)?.reactions).toEqual([
		{ emoji: "👍", count: 1, mine: true },
	]);

	applyChange(client, scope, {
		kind: "town.changed",
		postId: id(1),
		channelId: general,
		count: 0,
	});
	expect(find("all", 1)?.town).toEqual({ status: "ended" });

	applyChange(client, scope, {
		kind: "post.deleted",
		postId: id(1),
		channelId: general,
		removed: [id(2)],
	});
	expect(ids("all")).toEqual([id(1), id(3)]);
	expect(find("all", 1)).toMatchObject({
		body: null,
		authorName: "",
		canDelete: false,
	});
});

test("an edit replaces the text everywhere and keeps the rest of the post", () => {
	const reactions = [{ emoji: "🎉", count: 2, mine: true }];
	const { client, find } = feeds([post(1, { reactions }), post(2)]);
	expect(
		applyChange(client, scope, {
			kind: "post.edited",
			postId: id(1),
			channelId: general,
			body: "Fixed",
			mentions: [],
			editedAt: 9,
		}),
	).toEqual(["ontology", "notifications"]);
	for (const view of ["all", "thread"] as const)
		expect(find(view, 1)).toMatchObject({
			body: "Fixed",
			editedAt: new Date(9),
			reactions,
		});
	expect(find("all", 2)?.body).toBe("post 2");
});

test("a deleted post leaves the file gallery without a refetch", () => {
	const client = new QueryClient();
	const key = workspaceKeys(scope.userId, scope.workspaceId).files;
	const source = (n: number) => ({ id: id(n) }) as FileSource;
	client.setQueryData<InfiniteData<Files>>(key, {
		pages: [{ sources: [source(1), source(2), source(3)], before: null }],
		pageParams: [null],
	});
	expect(
		applyChange(client, scope, {
			kind: "post.deleted",
			postId: id(1),
			channelId: general,
			removed: [id(2)],
		}),
	).toEqual(["ontology"]);
	expect(
		client
			.getQueryData<InfiniteData<Files>>(key)
			?.pages[0]?.sources.map((item) => item.id),
	).toEqual([id(3)]);
	const withFile = post(4, {
		attachments: [{ id: "file" } as Post["attachments"][number]],
	});
	expect(
		applyChange(client, scope, { kind: "post.created", post: wire(withFile) }),
	).toEqual(["ontology", "files"]);
	expect(applyChange(client, scope, { kind: "ontology.changed" })).toEqual([
		"ontology",
	]);
});

test("a direct message joins its open conversation and moves the inbox preview", () => {
	const client = new QueryClient();
	const dms = workspaceKeys(scope.userId, scope.workspaceId).dms;
	const message = {
		id: "0190a000-0000-7000-8000-000000000009",
		body: "x".repeat(150),
		createdAt: 9,
		mine: true,
	};
	client.setQueryData([...dms, "conversation", "bea"], {
		messages: [],
		before: null,
	});
	client.setQueryData(
		[...dms, "inbox"],
		[
			{ memberId: null, name: "You", latest: null },
			{ memberId: "bea", name: "Bea", latest: null },
		],
	);
	const change = {
		kind: "dm.created" as const,
		peerId: "bea",
		message: message as never,
	};
	expect(applyChange(client, scope, change)).toEqual([]);
	applyChange(client, scope, change);
	expect(client.getQueryData([...dms, "conversation", "bea"])).toMatchObject({
		messages: [{ id: message.id, createdAt: new Date(9) }],
	});
	expect(client.getQueryData([...dms, "inbox"])).toMatchObject([
		{ memberId: null, latest: null },
		{
			memberId: "bea",
			latest: { id: message.id, mine: true, preview: "x".repeat(100) },
		},
	]);
	expect(applyChange(client, scope, { kind: "workspace.changed" })).toEqual([
		"everything",
	]);
});

test("a reaction refreshes only the list of people behind that emoji", () => {
	const client = new QueryClient();
	const prefix = workspaceKeys(scope.userId, scope.workspaceId).reactors;
	const changed = [...prefix, id(1), "🎉"];
	const others = [
		[...prefix, id(1), "👍"],
		[...prefix, id(2), "🎉"],
	];
	for (const key of [changed, ...others]) client.setQueryData(key, []);
	applyChange(client, scope, {
		kind: "reaction.changed",
		postId: id(1),
		channelId: general,
		emoji: "🎉",
		count: 1,
	});
	expect(client.getQueryState(changed)?.isInvalidated).toBe(true);
	for (const key of others)
		expect(client.getQueryState(key)?.isInvalidated).toBe(false);
});
