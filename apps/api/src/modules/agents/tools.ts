import {
	type AgentToolCall,
	refOf,
	type ToolResult,
} from "@townsqr/contract/agent-tools";
import type { ContractInputs } from "@townsqr/contract/contract";
import type { PostId } from "@townsqr/contract/model";
import { and, count, desc, eq, gt, isNull, lt, ne, sql } from "drizzle-orm";
import { appError, isAppError } from "#/core/errors.ts";
import { agentRun, post } from "#/db/schema/workspace.ts";
import type { WorkspaceScope } from "#/engine/scope.ts";
import {
	colleagues,
	handOver,
	handoverProblem,
} from "#/modules/agents/handover.ts";
import {
	actingAs,
	type Parties,
	parties,
	type Run,
	reachOf,
	say,
	speak,
} from "#/modules/agents/runs.ts";
import { threadPart, when } from "#/modules/agents/thread.ts";
import {
	channelPage,
	findChannel,
	findPost,
	openPage,
	pagesLinkingTo,
	type Reach,
	savePage,
	searchPages,
	searchPosts,
	threadPage,
} from "#/modules/pages/store.ts";
import { withoutRefs } from "#/modules/pages/text.ts";

// Enough for real research, and an end to a run that goes in circles.
const maxToolCalls = { answer: 25, work: 250 };
const threadsPerPage = 15;

class Refusal extends Error {}
type Input<T extends AgentToolCall["tool"]> = Extract<
	AgentToolCall,
	{ tool: T }
>["input"];
type Context = { db: WorkspaceScope["db"]; reach: Reach; run: Run };

function search({ db, reach }: Context, { query }: Input<"search">) {
	return {
		pages: searchPages(db, reach, query),
		messages: searchPosts(db, reach, query).map((row) => ({
			post: refOf(row.id),
			channel: reach.channels.get(row.channelId)?.name,
			at: when(row.at),
			author: row.author,
			text: row.text,
		})),
	};
}

function open({ db, reach }: Context, { key }: Input<"open_page">) {
	const found = openPage(db, reach, key);
	if (!found)
		throw new Refusal("There is no page with this key. Search for it instead.");
	return { ...found, linkedFrom: pagesLinkingTo(db, reach, found.key) };
}

function locate({ db, reach }: Context, ref: string) {
	const found = findPost(db, reach, ref);
	if (!found) throw new Refusal("There is no message with this reference.");
	return found;
}

function readThread(
	context: Context,
	{ post: ref, before }: Input<"read_thread">,
) {
	const { db, reach, run } = context;
	const found = locate(context, ref);
	const rootId = found.rootId ?? found.id;
	const from = before ? locate(context, before).id : null;
	const known = threadPage(db, reach, rootId, found.channelId);
	const part = threadPart(db, rootId, { before: from });
	// Reading the next part back closes the gap that this run started with.
	if (run.unreadBefore && from === run.unreadBefore && part.oldest) {
		const reached = known && part.oldest <= known.coversUntil;
		db.update(agentRun)
			.set({ unreadBefore: part.earlier && !reached ? part.oldest : null })
			.where(eq(agentRun.id, run.id))
			.run();
	}
	return {
		channel: reach.channels.get(found.channelId)?.name,
		page: before ? undefined : known?.page,
		messages: part.messages,
		olderBefore: part.earlier ? part.messages[0]?.post : null,
	};
}

function readChannel(
	context: Context,
	{ channel: name, before }: Input<"read_channel">,
) {
	const { db, reach } = context;
	const channel = findChannel(reach, name);
	if (!channel)
		throw new Refusal(
			`There is no such channel. You can read: ${[...reach.channels.values()].map((item) => item.slug).join(", ")}.`,
		);
	const from = before ? locate(context, before).id : null;
	const reply = sql.raw("reply");
	const rows = db
		.select({
			id: post.id,
			author: post.authorName,
			text: sql<string>`substr(${post.body}, 1, 400)`,
			createdAt: post.createdAt,
			replies: sql<number>`(select count(*) from ${post} as ${reply} where ${reply}.root_id = ${post}.id)`,
		})
		.from(post)
		.where(
			and(
				eq(post.channelId, channel.id),
				isNull(post.rootId),
				ne(post.authorId, ""),
				from ? lt(post.id, from) : undefined,
			),
		)
		.orderBy(desc(post.id))
		.limit(threadsPerPage + 1)
		.all();
	const threads = rows.slice(0, threadsPerPage);
	const oldest = threads.at(-1);
	return {
		channel: channel.name,
		page: before
			? undefined
			: (channelPage(db, reach, channel.id) ?? undefined),
		threads: threads.map(({ id, createdAt, ...row }) => ({
			post: refOf(id),
			at: when(createdAt),
			...row,
		})),
		olderBefore:
			rows.length > threadsPerPage && oldest ? refOf(oldest.id) : null,
	};
}

function unreadCount({ db, run }: Context, rootId: PostId) {
	if (!run.unreadBefore) return 0;
	return (
		db
			.select({ count: count() })
			.from(post)
			.where(
				and(
					sql`(${post.id} = ${rootId} or ${post.rootId} = ${rootId})`,
					lt(post.id, run.unreadBefore),
				),
			)
			.get()?.count ?? 0
	);
}

function save(context: Context, input: Input<"save_page">) {
	const { db, reach, run } = context;
	const { home } = reach;
	if (!home || !run.postId)
		throw new Refusal("Nothing is saved from a private conversation.");
	// Saving afterwards never makes the person who asked wait.
	if (run.state !== "done")
		throw new Refusal("Reply first. You will be asked what to save.");
	const draft = {
		title: input.title,
		body: input.body,
		version: input.version,
		writtenBy: run.agentId,
	};
	const keep = (...args: [Parameters<typeof savePage>[2], PostId?]) => {
		const [place, coversUntil] = args;
		const result = savePage(db, reach, place, { ...draft, coversUntil });
		if ("problem" in result) throw new Refusal(result.problem);
		return { saved: input.key, version: result.version };
	};
	if (input.key === "channel")
		return keep({ kind: "channel", name: home.id, channelId: home.id });
	if (input.key !== "thread")
		return keep({
			kind: "topic",
			name: input.key.slice("topic/".length),
			channelId: home.restricted ? home.id : null,
		});
	const asked = db
		.select({ rootId: post.rootId })
		.from(post)
		.where(eq(post.id, run.postId))
		.get();
	const rootId = asked?.rootId ?? run.postId;
	// A checkpoint replaces reading, so it may not skip anything.
	const unread = unreadCount(context, rootId);
	if (unread && run.unreadBefore)
		throw new Refusal(
			`You have not read ${unread} older messages of this thread. Call read_thread with post ${refOf(run.postId)} and before ${refOf(run.unreadBefore)} until none are left, or do not save the thread.`,
		);
	return keep({ kind: "thread", name: rootId, channelId: home.id }, run.postId);
}

// Asked before the reply, so the thread shows who works on what.
async function askAgent(
	context: Context,
	scope: WorkspaceScope,
	people: Parties,
	{ name, task }: Input<"ask_agent">,
) {
	const { run, reach } = context;
	if (!run.trusted)
		throw new Refusal("Only your owner can have you hand work to an agent.");
	if (!run.postId && !run.sessionId)
		throw new Refusal("Agents can be asked in a channel or a session.");
	if (run.state !== "running")
		throw new Refusal("You already replied. Only save notes now.");
	const problem = handoverProblem(scope, run);
	if (problem) throw new Refusal(problem);
	const others = await colleagues(scope, run, reach.home);
	const wanted = name.replace(/^@/, "").toLowerCase();
	const to = others.find((agent) => agent.name.toLowerCase() === wanted);
	if (!to)
		throw new Refusal(
			`There is no such agent here. You can ask: ${others.map((agent) => agent.name).join(", ") || "nobody"}.`,
		);
	const source = await speak(
		scope,
		run,
		people,
		`@${to.name} ${withoutRefs(task)}`,
	);
	handOver(scope, run, to, source);
	return {
		asked: to.name,
		next: "End your turn. Its answer starts you again.",
	};
}

async function postMessage(
	context: Context,
	scope: WorkspaceScope,
	people: Parties,
	{ channel: name, body, reply_to: ref }: Input<"post_message">,
) {
	const { run, reach } = context;
	if (!run.trusted || run.postId)
		throw new Refusal("Your reply is already posted here. Use that instead.");
	const channel = findChannel(reach, name);
	if (!channel) throw new Refusal("There is no such channel.");
	const parent = ref ? locate(context, ref) : null;
	if (parent && parent.channelId !== channel.id)
		throw new Refusal("That message is in another channel.");
	try {
		const id = await say(
			actingAs(scope, people),
			parent
				? { kind: "reply", parentId: parent.id }
				: { kind: "channel", channelId: channel.id },
			withoutRefs(body),
		);
		return { posted: refOf(id), channel: channel.name };
	} catch (error) {
		if (!isAppError(error)) throw error;
		throw new Refusal(
			`You are not a member of the private channel ${channel.name}. Your owner or a manager can add you.`,
		);
	}
}

function perform(
	context: Context,
	call: Exclude<AgentToolCall, { tool: "ask_agent" | "post_message" }>,
): object {
	switch (call.tool) {
		case "search":
			return search(context, call.input);
		case "open_page":
			return open(context, call.input);
		case "read_thread":
			return readThread(context, call.input);
		case "read_channel":
			return readChannel(context, call.input);
		case "save_page":
			return save(context, call.input);
	}
}

// Access is worked out again for every call, like every other step of a run.
export async function useTool(
	scope: WorkspaceScope,
	data: ContractInputs["agents"]["useTool"],
): Promise<ToolResult> {
	const { db, workspace } = scope;
	const run = db
		.update(agentRun)
		.set({ toolCalls: sql`${agentRun.toolCalls} + 1` })
		.where(
			and(
				eq(agentRun.id, data.id),
				eq(agentRun.ownerId, workspace.memberId),
				eq(agentRun.lease, data.lease),
				ne(agentRun.state, "queued"),
				gt(agentRun.leaseUntil, Date.now()),
			),
		)
		.returning()
		.get();
	const people = run && (await parties(scope, run));
	const reach = people && reachOf(scope, run, people);
	if (!reach)
		throw appError("MESSAGE_CONFLICT", 409, "This request is no longer open.");
	try {
		if (run.toolCalls > maxToolCalls[run.trusted ? "work" : "answer"])
			throw new Refusal(
				"That was your last look-up. Finish with what you have.",
			);
		const context = { db, reach, run };
		const { call } = data;
		const act = () => {
			if (call.tool === "ask_agent")
				return askAgent(context, scope, people, call.input);
			if (call.tool === "post_message")
				return postMessage(context, scope, people, call.input);
			return perform(context, call);
		};
		const result = await act();
		return { ok: true, text: JSON.stringify(result) };
	} catch (error) {
		if (error instanceof Refusal) return { ok: false, text: error.message };
		throw error;
	}
}
