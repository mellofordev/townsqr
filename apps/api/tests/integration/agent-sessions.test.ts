import type { AgentRun } from "@townsqr/contract/agent-runs";
import type { AgentToolCall } from "@townsqr/contract/agent-tools";
import type { ServerEvent } from "@townsqr/contract/sync";
import { expect, test, vi } from "vitest";
import {
	api,
	client,
	enableRoom,
	env,
	itemAt,
	login,
	setup,
	socketRequest,
	summary,
	watchWorkspace,
	workspaceDb,
} from "./fixtures.ts";

// Ada owns the workspace, Nova and Juno. Bob is a manager with his own Rex.
async function studio({ rooms = false } = {}) {
	if (rooms) await enableRoom();
	const ada = await login("ada");
	const data = await setup("Studio");
	const workspace = await summary();
	expect.assert(workspace?.inviteCode);
	const add = async (name: string, kind: "claude-code" | "codex") => ({
		name,
		...(await api.agents.create({ ...data, kind, name })),
	});
	const nova = await add("Nova", "claude-code");
	const juno = await add("Juno", "codex");
	const bob = await login("bob");
	await api.workspaces.join({ inviteCode: workspace.inviteCode });
	const bobId = (await summary())?.user.memberId;
	expect.assert(bobId);
	const rex = await add("Rex", "claude-code");
	client.cookie = ada;
	await api.members.changeRole({ ...data, memberId: bobId, role: "admin" });

	const sessionId = crypto.randomUUID();
	const target = { ...data, sessionId };
	const start = (body = "Fix the checkout", mentions: (typeof nova)[] = []) =>
		api.sessions.start({
			...target,
			body,
			mentions,
			agentId: nova.memberId,
			project: "shop",
		});
	const send = (body: string, mentions: (typeof nova)[] = []) =>
		api.sessions.send({ ...target, body, mentions });
	const get = () => api.sessions.get(target);
	async function claim() {
		const run = await api.agents.claimRun(data);
		expect.assert(run);
		return run;
	}
	const held = ({ id, lease }: AgentRun) => ({ ...data, id, lease });
	const answer = (run: AgentRun, body: string) =>
		api.agents.finishRun({
			...held(run),
			result: { outcome: "answered", body },
		});
	async function use(run: AgentRun, call: AgentToolCall) {
		const { ok, text } = await api.agents.useTool({ ...held(run), call });
		return ok ? JSON.parse(text) : { refused: text };
	}
	return {
		...{ ada, bob, data, nova, juno, rex, bobId, target, workspace },
		...{ start, send, get, claim, held, answer, use },
	};
}

test("a session runs its agent, shows the work and keeps the conversation", async () => {
	const { nova, target, data, start, send, get, claim, held, answer } =
		await studio();
	await start("Fix the **checkout**\n\nIt is slow");
	expect(await get()).toMatchObject({
		title: "Fix the checkout",
		project: "shop",
		agentId: nova.memberId,
		state: "waiting",
		runs: [{ agentId: nova.memberId, startedAt: null, steps: [] }],
	});
	const run = await claim();
	expect(run).toMatchObject({
		place: "session",
		conversation: target.sessionId,
		trusted: true,
		channel: null,
		memory: null,
		history: [],
		colleagues: [{ name: "Juno", mine: true }],
	});
	await api.agents.reportSteps({
		...held(run),
		steps: [{ kind: "command", text: "npm test" }],
	});
	await api.agents.reportSteps({
		...held(run),
		steps: [{ kind: "edit", text: "cart.js" }],
	});
	expect(await get()).toMatchObject({
		state: "working",
		runs: [
			{
				id: run.id,
				startedAt: expect.any(Number),
				steps: [{ text: "npm test" }, { text: "cart.js" }],
			},
		],
	});
	await answer(run, "Fixed.");
	const done = await get();
	expect(done).toMatchObject({ state: "idle", runs: [], unread: true });
	expect(done.messages.at(-1)).toMatchObject({
		author: { name: "Nova", agent: "claude-code" },
		mine: false,
		body: "Fixed.",
		work: { runId: run.id, steps: 2 },
	});
	expect(await api.sessions.steps({ ...data, runId: run.id })).toHaveLength(2);
	await api.sessions.markRead(target);
	expect((await api.sessions.list(data))[0]).toMatchObject({ unread: false });

	await send("Now add a test");
	const next = await claim();
	expect(next.conversation).toBe(run.conversation);
	expect(next.history.map(({ author, body }) => [author, body])).toEqual([
		["ada", "Fix the **checkout**\n\nIt is slow"],
		["Nova", "Fixed."],
	]);
	expect(next.requestMark > (next.history.at(-1)?.mark ?? "")).toBe(true);
});

test("a session is named after its first sentence", async () => {
	const { target, nova } = await studio();
	const name = async (body: string) => {
		const sessionId = crypto.randomUUID();
		await api.sessions.start({
			...target,
			sessionId,
			body,
			agentId: nova.memberId,
			project: null,
		});
		return (await api.sessions.get({ ...target, sessionId })).title;
	};
	expect(await name("Cart totals are wrong. Fix v2.1 please.")).toBe(
		"Cart totals are wrong",
	);
	expect(await name("Hi. Update to v2.1 and deploy")).toBe(
		"Hi. Update to v2.1 and deploy",
	);
	expect(await name("x".repeat(200))).toHaveLength(80);
});

test("nobody else can read, steer or even list a session", async () => {
	const { bob, data, target, nova, rex, start, claim, send } = await studio();
	await start();
	const run = await claim();
	await expect(send("@Rex join us", [rex])).rejects.toMatchObject({
		code: "MEMBER_NOT_FOUND",
	});
	client.cookie = bob;
	expect(await api.sessions.list(data)).toEqual([]);
	expect(await api.sessions.steps({ ...data, runId: run.id })).toEqual([]);
	for (const attempt of [
		() => api.sessions.get(target),
		() => send("Hello"),
		() => api.sessions.stop(target),
		() => api.sessions.remove(target),
		() => api.sessions.rename({ ...target, title: "Mine" }),
		() => api.sessions.setProject({ ...target, project: null }),
		() => api.sessions.markRead(target),
	])
		await expect(attempt()).rejects.toMatchObject({
			code: "SESSION_NOT_FOUND",
		});
	await expect(
		api.sessions.start({
			...target,
			sessionId: crypto.randomUUID(),
			body: "Use Ada's agent",
			agentId: nova.memberId,
			project: null,
		}),
	).rejects.toMatchObject({ code: "MEMBER_NOT_FOUND" });
	expect(await api.sessions.list(data)).toEqual([]);
});

test("tagging brings in another agent, and agents can ask each other", async () => {
	const { juno, start, send, claim, use, answer, get } = await studio();
	await start();
	const nova = await claim();
	expect(
		await use(nova, {
			tool: "ask_agent",
			input: { name: "Rex", task: "Look at this" },
		}),
	).toHaveProperty("refused");
	expect(
		await use(nova, {
			tool: "ask_agent",
			input: { name: "Juno", task: "Review the fix" },
		}),
	).toMatchObject({ asked: "Juno" });
	await answer(nova, "Fixed, @Juno is reviewing. Not @Rex.");
	const review = await claim();
	expect(review).toMatchObject({
		agent: { name: "Juno" },
		caller: { name: "Nova" },
		place: "session",
		trusted: true,
		request: "@Juno Review the fix",
	});
	await answer(review, "Looks good.");
	const back = await claim();
	expect(back).toMatchObject({ agent: { name: "Nova" }, reason: "returned" });
	await answer(back, "All done.");
	const { messages } = await get();
	expect(messages.map(({ author, body }) => `${author.name}: ${body}`)).toEqual(
		[
			"ada: Fix the checkout",
			"Nova: @Juno Review the fix",
			"Nova: Fixed, @Juno is reviewing. Not @Rex.",
			"Juno: Looks good.",
			"Nova: All done.",
		],
	);
	expect(messages[1]?.mentions).toMatchObject([{ name: "Juno" }]);
	expect(messages[1]?.work).toBeUndefined();
	expect(messages[2]).toMatchObject({
		mentions: [{ name: "Juno" }],
		work: { steps: 0 },
	});

	await send("@Juno double-check the tests", [juno]);
	expect(await claim()).toMatchObject({ agent: { name: "Juno" } });
});

test("a session reaches every channel its owner can read, and posts only as the agent may", async () => {
	const { data, nova, start, claim, use, workspace } = await studio();
	await api.channels.create({ ...data, name: "Deals" });
	const deals = (await summary())?.channels.find(
		({ name }) => name === "Deals",
	)?.id;
	expect.assert(deals);
	await api.channels.updateAccess({
		...data,
		channelId: deals,
		restricted: true,
	});
	await api.posts.create({
		...data,
		target: { kind: "channel", channelId: deals },
		body: "Acme offered nine million",
	});
	await start("What did Acme offer?");
	const run = await claim();
	const found = await use(run, {
		tool: "search",
		input: { query: "Acme offer" },
	});
	expect(found.messages).toMatchObject([{ channel: "Deals", author: "ada" }]);
	const post = (channel: string, body: string, reply_to?: string) =>
		use(run, { tool: "post_message", input: { channel, body, reply_to } });
	expect(await post("deals", "Hello")).toMatchObject({
		refused: expect.stringContaining("not a member"),
	});
	expect(await post("nowhere", "Hello")).toHaveProperty("refused");
	const { posted } = await post("#general", "Checkout is fixed, @bob");
	expect(posted).toBeTruthy();
	expect(await post("general", "And tested", posted)).toMatchObject({
		channel: itemAt(workspace.channels).name,
	});
	const { posts } = await api.posts.feed({
		...data,
		channelId: itemAt(workspace.channels).id,
		before: null,
	});
	expect(posts).toMatchObject([
		{
			authorMemberId: nova.memberId,
			body: "Checkout is fixed, @bob",
			mentions: [{ name: "bob" }],
		},
		{ authorMemberId: nova.memberId, body: "And tested" },
	]);
	expect(
		await use(run, {
			tool: "save_page",
			input: { key: "channel", title: "Deals", body: "Secret", version: 0 },
		}),
	).toHaveProperty("refused");
});

test("stopping ends the work at once and drops what was waiting", async () => {
	const { target, data, start, send, claim, held, answer, get } =
		await studio();
	await start();
	const run = await claim();
	await send("And then deploy");
	await api.sessions.stop(target);
	const stopped = await get();
	expect(stopped).toMatchObject({ state: "idle", runs: [] });
	expect(stopped.messages.at(-1)?.body).toBe(
		"I was stopped before I finished.",
	);
	expect(await api.agents.claimRun(data)).toBeNull();
	for (const late of [
		() => answer(run, "Too late"),
		() => api.agents.keepRun(held(run)),
		() =>
			api.agents.reportSteps({
				...held(run),
				steps: [{ kind: "note", text: "Still here" }],
			}),
	])
		await expect(late()).rejects.toMatchObject({ code: "MESSAGE_CONFLICT" });
	await api.sessions.remove(target);
	expect(await api.sessions.list(data)).toEqual([]);
	for (const table of ["agent_session", "session_message", "agent_run"])
		expect(
			await workspaceDb()
				.prepare(`select count(*) as n from ${table}`)
				.first("n"),
		).toBe(0);
});

test("a session waits a day for its computer, and a channel an hour", async () => {
	const { data, start, get, nova, workspace } = await studio();
	await start();
	await api.posts.create({
		...data,
		target: { kind: "channel", channelId: itemAt(workspace.channels).id },
		body: "@Nova hello",
		mentions: [nova],
	});
	const age = (hours: number) =>
		workspaceDb()
			.prepare("update agent_run set created_at = created_at - ?")
			.bind(hours * 3_600_000)
			.run();
	await age(2);
	expect((await get()).state).toBe("waiting");
	expect(await api.agents.claimRun(data)).toMatchObject({ place: "session" });
	expect(await api.agents.claimRun(data)).toBeNull();
});

test("only the owner's new pages hear about a session", async () => {
	const { ada, bob, data, target, start, send, claim, held } = await studio({
		rooms: true,
	});
	const { upgrade } = await import("#/modules/realtime/gateway.ts");
	async function connect(cookie: string, first: object) {
		const response = await upgrade(
			await socketRequest(cookie, data.organizationId),
			env,
		);
		const ws = (response as unknown as import("miniflare").Response).webSocket;
		expect.assert(ws);
		const events: ServerEvent[] = [];
		ws.addEventListener("message", (event) =>
			events.push(JSON.parse(String(event.data))),
		);
		ws.accept();
		ws.send(JSON.stringify(first));
		return events;
	}
	const hello = { type: "hello", since: null, channelId: null };
	const page = await connect(ada, { ...hello, sessions: true });
	const other = await connect(bob, { ...hello, sessions: true });
	const runner = await connect(ada, { type: "run-agents" });
	const old = await watchWorkspace(ada, data.organizationId);
	await vi.waitFor(() => expect(runner).toHaveLength(1));
	client.cookie = ada;
	await start();
	const run = await claim();
	await api.agents.reportSteps({
		...held(run),
		steps: [{ kind: "read", text: "cart.js" }],
	});
	await send("More");
	await api.sessions.stop(target);
	await vi.waitFor(() =>
		expect(runner.at(-1)).toMatchObject({
			type: "agents.stopped",
			runIds: expect.arrayContaining([run.id]),
		}),
	);
	expect(page).toContainEqual({
		type: "session.steps",
		sessionId: target.sessionId,
		runId: run.id,
		from: 0,
		steps: [{ kind: "read", text: "cart.js" }],
	});
	const heard = (events: ServerEvent[]) => JSON.stringify(events);
	expect(heard(page)).toContain("session.changed");
	expect(heard(other)).not.toContain(target.sessionId);
	expect(heard(old.events)).not.toContain(target.sessionId);

	const late = await connect(ada, { ...hello, since: 0, sessions: true });
	await vi.waitFor(() => expect(heard(late)).toContain("session.changed"));
	const lateOld = await connect(ada, { ...hello, since: 0 });
	await vi.waitFor(() => expect(lateOld.length).toBeGreaterThan(0));
	expect(heard(lateOld)).not.toContain("session.changed");
});
