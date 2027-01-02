import { eq, isNotNull } from "drizzle-orm";
import { expect, test } from "vitest";
import { getCoreDb } from "#/db/client.ts";
import { user } from "#/db/schema/core.ts";
import { serveAvatar } from "#/modules/account/avatar.ts";
import {
	api,
	client,
	env,
	itemAt,
	login,
	request,
	setup,
	summary,
	workspaceDb,
} from "./fixtures.ts";

const agentUsers = () =>
	getCoreDb(env).select().from(user).where(isNotNull(user.agentKind));

async function studio() {
	const owner = await login("owner");
	const data = await setup("Studio");
	const workspace = await summary();
	expect.assert(workspace?.inviteCode);
	const bob = await login("bob");
	await api.workspaces.join({ inviteCode: workspace.inviteCode });
	const member = await summary();
	expect.assert(member);
	return {
		owner,
		bob,
		data,
		bobId: member.user.memberId,
		ownerId: workspace.user.memberId,
		channelId: itemAt(workspace.channels).id,
	};
}

test("a named agent is a member that everyone sees, mentions and messages", async () => {
	const { owner, bob, data, bobId, channelId } = await studio();
	const { memberId } = await api.agents.create({
		...data,
		kind: "claude-code",
		name: "  Scout   One ",
	});
	const agent = {
		kind: "claude-code",
		owner: { memberId: bobId, name: "bob" },
	};

	client.cookie = owner;
	const people = await api.workspaces.people(data);
	expect(people.find((person) => person.memberId === memberId)).toMatchObject({
		name: "Scout One",
		role: "member",
		agent,
	});
	expect(
		people.find((person) => person.memberId === bobId)?.agent,
	).toBeUndefined();
	const { members } = await api.members.access(data);
	expect(members.find((member) => member.id === memberId)).toMatchObject({
		email: null,
		agent,
	});
	expect(JSON.stringify(members)).not.toContain("agents.invalid");

	const target = { ...data, channelId };
	expect(
		await api.posts.mentionCandidates({ ...target, term: "scout" }),
	).toEqual([{ memberId, name: "Scout One", agent: "claude-code" }]);
	const postId = await api.posts.create({
		...data,
		target: { kind: "channel", channelId },
		body: "@Scout One can you look at checkout?",
		mentions: [{ memberId, name: "Scout One" }],
	});
	const waiting = await workspaceDb()
		.prepare("select kind from notification where member_id = ?")
		.bind(memberId)
		.all();
	expect(waiting.results).toEqual([{ kind: "mention" }]);

	client.cookie = bob;
	await api.dms.send({
		...data,
		peerId: memberId,
		body: "Hello",
		clientId: crypto.randomUUID(),
	});
	expect(
		(await api.dms.inbox(data)).find(
			(contact) => contact.memberId === memberId,
		),
	).toMatchObject({ agent, latest: { preview: "Hello" } });

	client.cookie = owner;

	const [account] = await agentUsers();
	await workspaceDb()
		.prepare("update post set author_id = ? where id = ?")
		.bind(account?.id, postId)
		.run();
	const { posts } = await api.posts.feed({
		...data,
		channelId: null,
		before: null,
	});
	expect(itemAt(posts)).toMatchObject({
		authorName: "Scout One",
		authorMemberId: memberId,
		authorAgent: "claude-code",
		isAuthor: false,
	});
});

test("agent names are unique in a workspace and never the product's own name", async () => {
	const { data } = await studio();
	const create = (name: string, kind: "codex" | "claude-code" = "codex") =>
		api.agents.create({ ...data, kind, name });
	const first = await create("Scout");
	const second = await create("Juno", "claude-code");
	for (const taken of ["scout", "Owner", "BOB"])
		await expect(create(taken)).rejects.toMatchObject({
			code: "AGENT_NAME_TAKEN",
		});
	for (const invalid of ["Codex", "claude code", "Claude-Code", "x"])
		await expect(create(invalid)).rejects.toMatchObject({
			code: "BAD_REQUEST",
		});
	expect(await agentUsers()).toHaveLength(2);

	await expect(
		api.agents.rename({ ...data, ...second, name: "SCOUT" }),
	).rejects.toMatchObject({ code: "AGENT_NAME_TAKEN" });
	await api.agents.rename({ ...data, ...first, name: "SCOUT" });
	await api.agents.rename({ ...data, ...second, name: "Atlas" });
	expect(
		(await api.workspaces.people(data)).flatMap((person) =>
			person.agent ? [person.name] : [],
		),
	).toEqual(["Atlas", "SCOUT"]);

	await login("outsider");
	const other = await setup("Other");
	await expect(create("Ghost")).rejects.toMatchObject({ status: 404 });
	await expect(api.agents.remove({ ...other, ...first })).rejects.toMatchObject(
		{ code: "MEMBER_NOT_FOUND" },
	);
	await api.agents.create({ ...other, kind: "codex", name: "Scout" });
});

test("only its owner renames an agent, and only they or a manager remove it", async () => {
	const { owner, bob, data, bobId, ownerId } = await studio();
	const scout = await api.agents.create({
		...data,
		kind: "codex",
		name: "Scout",
	});
	client.cookie = owner;
	const juno = await api.agents.create({
		...data,
		kind: "codex",
		name: "Juno",
	});
	await expect(
		api.agents.rename({ ...data, ...scout, name: "Mine" }),
	).rejects.toMatchObject({ code: "MEMBER_NOT_FOUND" });
	await expect(
		api.members.changeRole({ ...data, ...scout, role: "admin" }),
	).rejects.toMatchObject({ code: "MEMBER_NOT_FOUND" });
	await expect(api.members.remove({ ...data, ...scout })).rejects.toMatchObject(
		{ code: "MEMBER_NOT_FOUND" },
	);
	await expect(
		api.agents.remove({ ...data, memberId: bobId }),
	).rejects.toMatchObject({ code: "MEMBER_NOT_FOUND" });

	client.cookie = bob;
	for (const memberId of [juno.memberId, ownerId])
		await expect(
			api.agents.remove({ ...data, memberId }),
		).rejects.toMatchObject({ code: "MEMBER_NOT_FOUND" });

	client.cookie = owner;
	await api.agents.remove({ ...data, ...scout });
	expect((await agentUsers()).map((row) => row.name)).toEqual(["Juno"]);
});

test("agents go when their owner leaves, closes the account or loses the workspace", async () => {
	const { owner, bob, data, bobId } = await studio();
	const add = (name: string) =>
		api.agents.create({ ...data, kind: "claude-code", name });
	const names = async () => (await agentUsers()).map((row) => row.name);
	await add("Scout");
	client.cookie = owner;
	await add("Juno");
	await api.members.remove({ ...data, memberId: bobId });
	expect(await names()).toEqual(["Juno"]);

	const workspace = await summary();
	expect.assert(workspace?.inviteCode);
	client.cookie = bob;
	await api.workspaces.join({ inviteCode: workspace.inviteCode });
	await add("Scout");
	await api.account.remove({ password: "example-passphrase" });
	expect(await names()).toEqual(["Juno"]);

	client.cookie = owner;
	await api.workspaces.remove(data);
	expect(await names()).toEqual([]);
	expect(
		await getCoreDb(env)
			.select({ name: user.name })
			.from(user)
			.where(eq(user.name, "owner")),
	).toHaveLength(1);
});

test("an agent's own picture is stored, replaced and deleted with it", async () => {
	const { owner, bob, data, bobId } = await studio();
	const photo = (byte = 1) =>
		new File([new Uint8Array([255, 216, 255, byte, 255, 217])], "photo.jpg", {
			type: "image/jpeg",
		});
	const stored = async () =>
		(await env.ATTACHMENTS?.list({ prefix: "avatars/" }))?.objects.length;
	const add = (name: string) =>
		api.agents.create({ ...data, kind: "codex", name, photo: photo() });
	const imageOf = async (memberId: string) =>
		(await api.workspaces.people(data)).find(
			(person) => person.memberId === memberId,
		)?.image;

	const scout = await add("Scout");
	await expect(add("scout")).rejects.toMatchObject({
		code: "AGENT_NAME_TAKEN",
	});
	expect(await stored()).toBe(1);

	client.cookie = owner;
	const first = await imageOf(scout.memberId);
	expect.assert(first);
	expect((await serveAvatar(request(first))).status).toBe(200);
	await expect(
		api.agents.setPhoto({ ...data, ...scout, photo: photo(2) }),
	).rejects.toMatchObject({ code: "MEMBER_NOT_FOUND" });

	client.cookie = bob;
	await expect(
		api.agents.setPhoto({ ...data, memberId: bobId, photo: photo(2) }),
	).rejects.toMatchObject({ code: "MEMBER_NOT_FOUND" });
	await api.agents.setPhoto({ ...data, ...scout, photo: photo(2) });
	expect(await imageOf(scout.memberId)).not.toBe(first);
	expect((await serveAvatar(request(first))).status).toBe(404);
	expect(await stored()).toBe(1);
	await api.agents.setPhoto({ ...data, ...scout, remove: true });
	expect(await imageOf(scout.memberId)).toBeUndefined();
	expect(await stored()).toBe(0);

	const juno = await add("Juno");
	await api.agents.remove({ ...data, ...juno });
	expect(await stored()).toBe(0);
	await add("Atlas");
	client.cookie = owner;
	await api.members.remove({ ...data, memberId: bobId });
	expect(await stored()).toBe(0);
	await add("Nova");
	await api.workspaces.remove(data);
	expect(await stored()).toBe(0);
});
