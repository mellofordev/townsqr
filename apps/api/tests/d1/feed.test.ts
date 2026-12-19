import { conversations } from "@townsqr/client/posts";
import type { PostId } from "@townsqr/contract/model";
import { expect, test } from "vitest";
import { newPostId } from "#/server/ids.ts";
import { api, client, itemAt, login, setup, summary } from "./fixtures.ts";

test("posts, nested replies and reactions are scoped to a workspace and shared by members", async () => {
	await login("alex");
	await setup("Studio");
	const studio = await summary();
	expect.assert(studio?.inviteCode);
	const organizationId = studio.id;
	const channelId = itemAt(studio.channels).id;
	const feed = () =>
		api.posts.feed({ organizationId, channelId, before: null });
	const root = await api.posts.create({
		organizationId,
		target: { kind: "channel", channelId },
		body: "  First post ",
	});
	const reply = (parentId: PostId) =>
		api.posts.create({
			organizationId,
			target: { kind: "reply", parentId },
			body: "Comment",
		});
	const react = (active: boolean) =>
		api.posts.react({ organizationId, postId: root, emoji: "👍", active });
	await react(true);
	await react(true);
	await login("sam");
	await setup("Another team");
	await expect(feed()).rejects.toMatchObject({ status: 404 });
	await expect(reply(root)).rejects.toMatchObject({ status: 404 });
	await expect(react(true)).rejects.toMatchObject({ status: 404 });
	await api.workspaces.join({ inviteCode: studio.inviteCode });
	expect((await feed()).posts[0]).toMatchObject({
		body: "First post",
		authorName: "alex",
		reactions: [{ emoji: "👍", mine: false, count: 1 }],
	});
	const comment = await reply(root);
	const nested = await reply(comment);
	const deeper = await reply(nested);
	await react(true);
	await api.posts.react({
		organizationId,
		postId: nested,
		emoji: "🎉",
		active: true,
	});
	expect((await feed()).posts).toMatchObject([
		{
			id: root,
			parentId: null,
			reactions: [{ emoji: "👍", mine: true, count: 2 }],
		},
		{ id: comment, parentId: root, authorName: "sam" },
		{
			id: nested,
			parentId: comment,
			reactions: [{ emoji: "🎉", mine: true, count: 1 }],
		},
		{ id: deeper, parentId: nested, channelId },
	]);
	const conversation = itemAt(conversations((await feed()).posts));
	expect(conversation.replies[0]?.replies[0]?.replies[0]?.id).toBe(deeper);
	expect(conversation.commentCount).toBe(3);
	await react(false);
	expect(itemAt((await feed()).posts).reactions).toEqual([
		{ emoji: "👍", mine: false, count: 1 },
	]);
	await expect(reply(newPostId())).rejects.toMatchObject({ status: 404 });
	await expect(
		api.posts.create({
			organizationId,
			target: { kind: "channel", channelId: "missing" },
			body: "No",
		}),
	).rejects.toMatchObject({ status: 404 });
	await expect(
		api.posts.create({
			organizationId,
			target: { kind: "channel", channelId },
			body: "   ",
		}),
	).rejects.toThrow();
	client.cookie = "";
	await expect(feed()).rejects.toMatchObject({ status: 401 });
});

test("older pages keep complete conversations and channel feeds exclude unrelated posts", async () => {
	await login("pat");
	const { organizationId } = await setup("Team");
	await api.channels.create({ organizationId, name: "Support" });
	const workspace = await summary();
	expect.assert(workspace);
	const [general, support] = workspace.channels;
	expect.assert(general && support);
	const post = (channelId: string) =>
		api.posts.create({
			organizationId,
			target: { kind: "channel", channelId },
			body: "Update",
		});
	const root = await post(support.id);
	for (let i = 0; i < 20; i++) await post(general.id);
	const reply = await api.posts.create({
		organizationId,
		target: { kind: "reply", parentId: root },
		body: "Late reply",
	});
	const page = await api.posts.feed({
		organizationId,
		channelId: null,
		before: null,
	});
	expect(page.posts).toHaveLength(20);
	expect(page.before).toBeTruthy();
	expect(page.posts.every((p) => p.channelId === general.id)).toBe(true);
	const older = await api.posts.feed({
		organizationId,
		channelId: null,
		before: page.before,
	});
	expect(older.posts.map((p) => p.id)).toEqual([root, reply]);
	expect(older.before).toBeNull();
	const filtered = await api.posts.feed({
		organizationId,
		channelId: support.id,
		before: null,
	});
	expect(filtered).toEqual(older);
	const detail = (postId: typeof root, channelId: string | null) =>
		api.posts.feed({ organizationId, postId, channelId, before: null });
	expect(await detail(root, null)).toEqual(older);
	expect(await detail(root, support.id)).toEqual(older);
	expect((await detail(root, general.id)).posts).toEqual([]);
	expect((await detail(reply, null)).posts).toEqual([]);
});

test("deletion is author-only, preserving other replies until the last one is removed", async () => {
	const owner = await login("lee");
	const { organizationId } = await setup("Workshop");
	const workspace = await summary();
	expect.assert(workspace?.inviteCode);
	const channelId = itemAt(workspace.channels).id;
	const feed = async () =>
		(await api.posts.feed({ organizationId, channelId, before: null })).posts;
	const write = (body: string, parentId?: PostId) =>
		api.posts.create({
			organizationId,
			body,
			target: parentId
				? { kind: "reply", parentId }
				: { kind: "channel", channelId },
		});
	const remove = (postId: PostId) =>
		api.posts.remove({ organizationId, postId });
	const root = await write("Sensitive text");
	const other = await write("Other conversation");
	const member = await login("em");
	await expect(remove(root)).rejects.toMatchObject({ status: 404 });
	await api.workspaces.join({ inviteCode: workspace.inviteCode });
	const comment = await write("Comment", root);
	const nested = await write("Reply", comment);
	const sibling = await write("Sibling", root);
	const react = () =>
		api.posts.react({
			organizationId,
			postId: root,
			emoji: "👍",
			active: true,
		});
	await react();
	await expect(remove(root)).rejects.toMatchObject({ status: 404 });
	expect((await feed())[0]).toMatchObject({
		canDelete: false,
		body: "Sensitive text",
		reactions: [{ count: 1 }],
	});
	client.cookie = owner;
	await expect(remove(comment)).rejects.toMatchObject({ status: 404 });
	expect(itemAt(await feed()).canDelete).toBe(true);
	await remove(root);
	await expect(remove(root)).rejects.toMatchObject({ status: 404 });
	await expect(react()).rejects.toMatchObject({ status: 404 });
	await expect(write("Late comment", root)).rejects.toMatchObject({
		status: 404,
	});
	client.cookie = member;
	await remove(comment);
	expect(await feed()).toMatchObject([
		{ id: root, body: null, authorName: "", canDelete: false, reactions: [] },
		{ id: other },
		{ id: comment, body: null, canDelete: false },
		{ id: nested, body: "Reply", canDelete: true },
		{ id: sibling, body: "Sibling" },
	]);
	expect(
		conversations(await feed()).find((c) => c.id === root)?.commentCount,
	).toBe(2);
	await remove(nested);
	expect((await feed()).map((p) => p.id)).toEqual([root, other, sibling]);
	await remove(sibling);
	expect((await feed()).map((p) => p.id)).toEqual([other]);
});
