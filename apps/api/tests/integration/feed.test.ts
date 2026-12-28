import { conversations } from "@townsqr/client/posts";
import type { PostId } from "@townsqr/contract/model";
import { expect, test } from "vitest";
import { newPostId } from "#/core/ids.ts";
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
	await expect(
		api.posts.reactors({ organizationId, postId: root, emoji: "👍" }),
	).rejects.toMatchObject({ status: 404 });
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
	const reactors = () =>
		api.posts.reactors({ organizationId, postId: root, emoji: "👍" });
	expect(await reactors()).toMatchObject([{ name: "sam" }, { name: "alex" }]);
	const conversation = itemAt(conversations((await feed()).posts));
	expect(conversation.replies[0]?.replies[0]?.replies[0]?.id).toBe(deeper);
	expect(conversation.commentCount).toBe(3);
	await react(false);
	expect(await reactors()).toMatchObject([{ name: "alex" }]);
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

test("authors delete whole posts, while a deleted comment keeps its replies", async () => {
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
	expect(itemAt(await feed())).toMatchObject({
		isAuthor: true,
		canDelete: true,
	});
	client.cookie = member;
	await remove(comment);
	expect(await feed()).toMatchObject([
		{ id: root, body: "Sensitive text" },
		{ id: other },
		{ id: comment, body: null, authorName: "", canDelete: false },
		{ id: nested, body: "Reply", canDelete: true },
		{ id: sibling, body: "Sibling" },
	]);
	expect(
		conversations(await feed()).find((c) => c.id === root)?.commentCount,
	).toBe(2);
	await remove(nested);
	expect((await feed()).map((p) => p.id)).toEqual([root, other, sibling]);
	client.cookie = owner;
	expect(
		(await api.notifications.list({ organizationId, before: null })).unread,
	).toBeGreaterThan(0);
	await remove(root);
	expect((await feed()).map((p) => p.id)).toEqual([other]);
	expect(
		await api.notifications.list({ organizationId, before: null }),
	).toMatchObject({ unread: 0, items: [] });
	await expect(remove(root)).rejects.toMatchObject({ status: 404 });
	await expect(react()).rejects.toMatchObject({ status: 404 });
	await expect(write("Late comment", root)).rejects.toMatchObject({
		status: 404,
	});
	client.cookie = member;
	await expect(remove(sibling)).rejects.toMatchObject({ status: 404 });
});

test("owners and admins delete other people's posts and comments but cannot edit them", async () => {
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
	const ownerPost = await write("From the owner");
	const author = await login("em");
	await api.workspaces.join({ inviteCode: workspace.inviteCode });
	const first = await write("First");
	const comment = await write("Comment", first);
	const second = await write("Second");
	const moderator = await login("sam");
	await api.workspaces.join({ inviteCode: workspace.inviteCode });
	const reply = await write("Reply", comment);
	await expect(remove(first)).rejects.toMatchObject({ status: 404 });
	expect((await feed()).map((p) => p.canDelete)).toEqual([
		false,
		false,
		false,
		false,
		true,
	]);

	client.cookie = owner;
	const sam = (await api.members.access({ organizationId })).members.find(
		(member) => member.name === "sam",
	);
	expect.assert(sam);
	await remove(comment);
	expect((await feed()).find((p) => p.id === comment)).toMatchObject({
		body: null,
		isAuthor: false,
		canDelete: false,
	});
	await expect(remove(comment)).rejects.toMatchObject({ status: 404 });
	await api.members.changeRole({
		organizationId,
		memberId: sam.id,
		role: "admin",
	});

	client.cookie = moderator;
	expect((await feed()).find((p) => p.id === first)).toMatchObject({
		isAuthor: false,
		canDelete: true,
	});
	await expect(
		api.posts.edit({ organizationId, postId: first, body: "Changed" }),
	).rejects.toMatchObject({ status: 404 });
	await remove(first);
	expect((await feed()).map((p) => p.id)).toEqual([ownerPost, second]);
	await expect(remove(reply)).rejects.toMatchObject({ status: 404 });

	client.cookie = author;
	await expect(remove(ownerPost)).rejects.toMatchObject({ status: 404 });
	await remove(second);
	expect((await feed()).map((p) => p.id)).toEqual([ownerPost]);
});

test("authors edit their posts, which refreshes search and notifies only newly tagged people", async () => {
	const owner = await login("lee");
	const { organizationId } = await setup("Workshop");
	const workspace = await summary();
	expect.assert(workspace?.inviteCode);
	const channelId = itemAt(workspace.channels).id;
	const member = await login("em");
	await api.workspaces.join({ inviteCode: workspace.inviteCode });
	client.cookie = owner;
	const em = (await api.workspaces.people({ organizationId })).find(
		(person) => person.name === "em",
	);
	expect.assert(em);
	const tag = { memberId: em.memberId, name: "em" };
	const inbox = () => api.notifications.list({ organizationId, before: null });
	const search = async (query: string) =>
		(await api.ontology.search({ organizationId, query })).nodes.map((node) =>
			String(node.id),
		);
	const root = await api.posts.create({
		organizationId,
		target: { kind: "channel", channelId },
		body: "Launch on tuesday",
	});
	const edit = (body: string, mentions: (typeof tag)[] = []) =>
		api.posts.edit({ organizationId, postId: root, body, mentions });
	const read = async () =>
		itemAt(
			(await api.posts.feed({ organizationId, channelId, before: null })).posts,
		);
	expect((await read()).editedAt).toBeUndefined();
	await edit("Launch on tuesday");
	expect((await read()).editedAt).toBeUndefined();
	await expect(edit("  ")).rejects.toMatchObject({ status: 400 });

	await edit("Launch on friday @em", [tag]);
	expect(await read()).toMatchObject({
		body: "Launch on friday @em",
		mentions: [tag],
		editedAt: expect.any(Date),
	});
	expect(await search("friday")).toContain(root);
	expect(await search("tuesday")).not.toContain(root);

	client.cookie = member;
	await expect(edit("Hijacked")).rejects.toMatchObject({ status: 404 });
	expect(await inbox()).toMatchObject({
		unread: 1,
		items: [{ kind: "mention", postId: root, preview: "Launch on friday @em" }],
	});
	client.cookie = owner;
	await edit("Launch on monday");
	expect((await read()).mentions).toEqual([]);
	await edit("## Launch\n- on **monday** @em", [tag]);
	client.cookie = member;
	expect((await inbox()).items).toMatchObject([
		{ postId: root, preview: "Launch\non monday @em" },
	]);

	client.cookie = owner;
	await api.posts.remove({ organizationId, postId: root });
	await expect(edit("Too late")).rejects.toMatchObject({ status: 404 });
});
