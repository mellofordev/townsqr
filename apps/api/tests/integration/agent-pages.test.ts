import type { AgentRun } from "@townsqr/contract/agent-runs";
import { type AgentToolCall, refOf } from "@townsqr/contract/agent-tools";
import type { ChannelId, PostId } from "@townsqr/contract/model";
import { expect, test } from "vitest";
import {
	api,
	client,
	itemAt,
	login,
	setup,
	summary,
	workspaceDb,
} from "./fixtures.ts";

type Saved = Extract<AgentToolCall, { tool: "save_page" }>["input"];

// Ada owns the workspace and Nova. Bob is a teammate. Ada stays signed in.
async function studio() {
	const ada = await login("ada");
	const data = await setup("Studio");
	const workspace = await summary();
	expect.assert(workspace?.inviteCode);
	const general = itemAt(workspace.channels).id;
	const { memberId: novaId } = await api.agents.create({
		...data,
		kind: "claude-code",
		name: "Nova",
	});
	const bob = await login("bob");
	await api.workspaces.join({ inviteCode: workspace.inviteCode });
	const bobId = (await summary())?.user.memberId;
	expect.assert(bobId);
	client.cookie = ada;

	const say = (body: string, channelId = general) =>
		api.posts.create({ ...data, target: { kind: "channel", channelId }, body });
	const reply = (parentId: PostId, body: string) =>
		api.posts.create({ ...data, target: { kind: "reply", parentId }, body });
	const nova = [{ memberId: novaId, name: "Nova" }];
	async function ask(
		where: { thread: PostId } | { channel: ChannelId },
		body = "@Nova?",
	) {
		await api.posts.create({
			...data,
			target:
				"thread" in where
					? { kind: "reply", parentId: where.thread }
					: { kind: "channel", channelId: where.channel },
			body,
			mentions: nova,
		});
		const run = await api.agents.claimRun(data);
		expect.assert(run);
		return run;
	}
	const done = ({ id, lease }: AgentRun, body = "Done") =>
		api.agents.finishRun({
			...data,
			id,
			lease,
			result: { outcome: "answered", body },
		});
	async function use({ id, lease }: AgentRun, call: AgentToolCall) {
		const { ok, text } = await api.agents.useTool({ ...data, id, lease, call });
		return ok ? JSON.parse(text) : { refused: text };
	}
	const save = (run: AgentRun, input: Partial<Saved> & { body: string }) =>
		use(run, {
			tool: "save_page",
			input: { key: "topic/launch", title: "The launch", version: 0, ...input },
		});
	const open = (run: AgentRun, key = "topic/launch") =>
		use(run, { tool: "open_page", input: { key } });
	const search = (run: AgentRun, query: string) =>
		use(run, { tool: "search", input: { query } });
	async function secret(members = [bobId as string, novaId]) {
		await api.channels.create({ ...data, name: "Deals" });
		const channelId = (await summary())?.channels.find(
			({ name }) => name === "Deals",
		)?.id;
		expect.assert(channelId);
		await api.channels.updateAccess({ ...data, channelId, restricted: true });
		await api.channels.updateAccess({
			...data,
			channelId,
			wasRestricted: true,
			grant: members,
			revoke: [],
		});
		return channelId;
	}
	return {
		...{ ada, bob, bobId, data, general, novaId },
		...{ say, reply, ask, done, use, save, open, search, secret },
	};
}

const cite = (id: PostId) => `[post ${refOf(id)}]`;

test("an agent saves what was decided and the next one finds it", async () => {
	const { say, ask, done, save, open, search, general } = await studio();
	const decided = await say("We ship annual plans first");
	const first = await ask({ channel: general });
	expect(
		await save(first, { body: `Annual plans ship first ${cite(decided)}` }),
	).toMatchObject({ refused: expect.stringContaining("Reply first") });
	await done(first);
	const body = `# Plans\n- Annual plans ship first ${cite(decided)}\nLinks: [[channel/general]]`;
	expect(await save(first, { body })).toEqual({
		saved: "topic/launch",
		version: 1,
	});

	const second = await ask({ channel: general }, "@Nova launching soon?");
	expect(second.related).toEqual([
		{ key: "topic/launch", title: "The launch" },
	]);
	expect(await open(second)).toEqual({
		key: "topic/launch",
		title: "The launch",
		body,
		version: 1,
		linkedFrom: [],
	});
	const found = await search(second, "annual plan shipping");
	expect(found.pages).toHaveLength(1);
	expect(found.messages).toMatchObject([
		{ post: refOf(decided), channel: "general", author: "ada" },
	]);
	await done(second);
});

test("a page needs a real message behind every line", async () => {
	const { say, ask, done, save, general } = await studio();
	const decided = await say("We ship in May");
	const run = await ask({ channel: general });
	await done(run);
	for (const body of [
		"Refunds are unlimited",
		`Ships in May ${cite(decided)}\nRefunds are unlimited`,
		"Refunds are unlimited [post 0000000000000000]",
		"Links: [[topic/refunds]]",
	])
		expect(await save(run, { body })).toMatchObject({
			refused: expect.stringMatching(/message/),
		});
});

test("two agents cannot overwrite each other", async () => {
	const { say, ask, done, save, general } = await studio();
	const post = await say("We ship in May");
	const run = await ask({ channel: general });
	await done(run);
	const body = `Ships in May ${cite(post)}`;
	await save(run, { body });
	expect(await save(run, { body })).toMatchObject({
		refused: expect.stringContaining("version 1"),
	});
	expect(await save(run, { body, version: 1 })).toMatchObject({ version: 2 });
	const versions = await workspaceDb()
		.prepare("select version from page_version")
		.all();
	expect(versions.results).toEqual([{ version: 1 }]);
});

test("nothing from a private channel reaches an open one", async () => {
	const { data, say, ask, done, save, open, search, use, secret, general } =
		await studio();
	const deals = await secret();
	const price = await say("We offer Acme nine million", deals);
	const inside = await ask({ channel: deals });
	await done(inside);
	await save(inside, { body: `Acme: nine million ${cite(price)}` });
	expect(await open(inside)).toMatchObject({ version: 1 });

	const outside = await ask({ channel: general }, "@Nova Acme launch price?");
	expect(outside.related).toEqual([]);
	expect(await search(outside, "Acme nine million")).toMatchObject({
		pages: [],
		messages: [{ author: "ada", text: "@Nova Acme launch price?" }],
	});
	expect(await open(outside)).toHaveProperty("refused");
	for (const call of [
		{ tool: "read_thread", input: { post: refOf(price) } },
		{ tool: "read_channel", input: { channel: "deals" } },
	] as const)
		expect(await use(outside, call)).toHaveProperty("refused");
	await done(outside);
	expect(
		await save(outside, { body: `Nine million ${cite(price)}` }),
	).toHaveProperty("refused");
	// The same name is free, and neither page shows the other.
	const may = await say("We ship in May");
	expect(
		await save(outside, { body: `Ships in May ${cite(may)}` }),
	).toMatchObject({ version: 1 });
	expect((await open(outside)).body).toContain("May");
	expect((await open(inside)).body).toContain("Acme");

	await api.channels.updateAccess({
		...data,
		channelId: general,
		restricted: true,
	});
	expect(await open(inside)).toMatchObject({
		body: expect.stringContaining("Acme"),
	});
	expect(await search(inside, "ship May")).toMatchObject({
		pages: [],
		messages: [],
	});
});

test("a direct message reads what the owner and the agent may read, and saves nothing", async () => {
	const { data, novaId, say, done, save, search, secret } = await studio();
	const deals = await secret([novaId]);
	await say("We offer Acme nine million", deals);
	const ask = async () => {
		await api.dms.send({
			...data,
			peerId: novaId,
			body: "Acme?",
			clientId: crypto.randomUUID(),
		});
		const run = await api.agents.claimRun(data);
		expect.assert(run);
		return run;
	};
	const first = await ask();
	expect((await search(first, "Acme")).messages).toHaveLength(1);
	await done(first);
	expect(await save(first, { body: "Anything" })).toHaveProperty("refused");
	await api.channels.updateAccess({
		...data,
		channelId: deals,
		wasRestricted: true,
		grant: [],
		revoke: [novaId],
	});
	expect(await search(await ask(), "Acme")).toEqual({
		pages: [],
		messages: [],
	});
});

test("a deleted message takes its lines with it, and an edited one marks them", async () => {
	const { data, say, ask, done, save, open, search, general } = await studio();
	const key = await say("The password is hunter2");
	const date = await say("We ship in May");
	const run = await ask({ channel: general });
	await done(run);
	await save(run, {
		body: `Password: hunter2 ${cite(key)}\nShips in May ${cite(date)}`,
	});
	await save(run, {
		body: `The password is hunter2 ${cite(key)}\nShips in May ${cite(date)}`,
		version: 1,
	});
	await api.posts.remove({ ...data, postId: key });
	expect((await open(run)).body).toBe(`Ships in May ${cite(date)}`);
	expect(await search(run, "hunter2")).toEqual({ pages: [], messages: [] });
	const stored = await workspaceDb()
		.prepare(
			"select (select count(*) from page where body like '%hunter2%') + (select count(*) from page_version where body like '%hunter2%') as n",
		)
		.first("n");
	expect(stored).toBe(0);

	await new Promise((done) => setTimeout(done, 5));
	await api.posts.edit({ ...data, postId: date, body: "We ship in June" });
	expect((await open(run)).body).toContain("outdated");
	expect((await search(run, "June")).messages).toHaveLength(1);
	expect((await search(run, "May")).messages).toHaveLength(0);
	await api.posts.remove({ ...data, postId: date });
	expect(await open(run)).toHaveProperty("refused");
});

test("deleting a channel removes what was noted from it", async () => {
	const { data, say, ask, done, save, general } = await studio();
	await api.channels.create({ ...data, name: "Ops" });
	const ops = (await summary())?.channels.find(
		({ name }) => name === "Ops",
	)?.id;
	expect.assert(ops);
	const post = await say("Backups run at noon", ops);
	const run = await ask({ channel: general });
	await done(run);
	await save(run, { body: `Backups at noon ${cite(post)}` });
	await api.channels.remove({ ...data, channelId: ops });
	for (const table of ["page", "page_source", "page_version"])
		expect(
			await workspaceDb()
				.prepare(`select count(*) as n from ${table}`)
				.first("n"),
		).toBe(0);
});

test("a thread's page replaces the messages it covers, and cannot skip any", async () => {
	const { say, reply, ask, done, use, save } = await studio();
	const root = await say("Checkout is slow");
	const ids: PostId[] = [];
	for (let i = 0; i < 50; i++) ids.push(await reply(root, `Finding ${i}`));
	const run = await ask({ thread: root });
	expect(run).toMatchObject({
		shortened: true,
		checkpoint: null,
		memory: "thread-and-topics",
	});
	expect(run.history).toHaveLength(40);
	await done(run);
	const body = `Nine causes ruled out ${cite(itemAt(ids, 9))}`;
	const keep = () =>
		save(run, { key: "thread", title: "Slow checkout", body, version: 0 });
	expect(await keep()).toMatchObject({
		refused: expect.stringContaining("11 older messages"),
	});
	const older = await use(run, {
		tool: "read_thread",
		input: { post: refOf(root), before: itemAt(run.history).post ?? "" },
	});
	expect(older.messages).toHaveLength(11);
	expect(older.olderBefore).toBeNull();
	expect(await keep()).toMatchObject({ version: 1 });

	await reply(root, "It was the tax lookup");
	const next = await ask({ thread: root });
	expect(next.checkpoint).toMatchObject({ title: "Slow checkout", body });
	expect(next).toMatchObject({ shortened: false, memory: "topics" });
	expect(next.history.map((message) => message.body)).toEqual([
		"Done",
		"It was the tax lookup",
	]);
});

test("look-ups end with the run's lease and have a limit", async () => {
	const { ask, search, bob, ada, data, novaId, general } = await studio();
	client.cookie = bob;
	await api.posts.create({
		...data,
		target: { kind: "channel", channelId: general },
		body: "@Nova?",
		mentions: [{ memberId: novaId, name: "Nova" }],
	});
	client.cookie = ada;
	const answering = await api.agents.claimRun(data);
	expect.assert(answering);
	for (let i = 0; i < 25; i++)
		expect(await search(answering, 'plan" OR *')).toHaveProperty("messages");
	expect(await search(answering, "plan")).toHaveProperty("refused");
	const run = await ask({ channel: general });
	client.cookie = bob;
	await expect(search(run, "x")).rejects.toMatchObject({
		code: "MESSAGE_CONFLICT",
	});
	client.cookie = ada;
	await workspaceDb().prepare("update agent_run set lease_until = 0").run();
	await expect(search(run, "plan")).rejects.toMatchObject({
		code: "MESSAGE_CONFLICT",
	});
});

test("a reply never shows message references", async () => {
	const { data, say, ask, done, general } = await studio();
	const post = await say("We ship in May");
	const run = await ask({ channel: general });
	await done(run, `In May ${cite(post)}, as Ada said (post ${refOf(post)}).`);
	const { posts } = await api.posts.feed({
		...data,
		channelId: null,
		before: null,
	});
	expect(posts.find(({ authorName }) => authorName === "Nova")?.body).toBe(
		"In May, as Ada said.",
	);
});
