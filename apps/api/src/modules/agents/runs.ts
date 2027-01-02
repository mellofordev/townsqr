import {
	type AgentRun,
	type AgentRunResult,
	runnableKinds,
} from "@townsqr/contract/agent-runs";
import { refOf } from "@townsqr/contract/agent-tools";
import type { ContractInputs } from "@townsqr/contract/contract";
import type { PostId } from "@townsqr/contract/model";
import { includesMention, type PostTarget } from "@townsqr/contract/posts";
import { maxSteps } from "@townsqr/contract/sessions";
import {
	and,
	asc,
	desc,
	eq,
	gt,
	gte,
	inArray,
	lt,
	lte,
	ne,
	or,
	sql,
} from "drizzle-orm";
import { appError } from "#/core/errors.ts";
import { organizationMember, user } from "#/db/schema/core.ts";
import {
	agentRun,
	directMessage,
	organizationChannel,
	post,
	sessionMessage,
} from "#/db/schema/workspace.ts";
import type { WorkspaceScope } from "#/engine/scope.ts";
import type { Source } from "#/modules/agents/calls.ts";
import { colleagues, reportBack } from "#/modules/agents/handover.ts";
import {
	fitting,
	maxHistory,
	threadPart,
	when,
} from "#/modules/agents/thread.ts";
import { conversationKey, dmOperations } from "#/modules/dms/operations.ts";
import { channelPeople } from "#/modules/members/people.ts";
import {
	channelPage,
	type Reach,
	searchPages,
	threadPage,
} from "#/modules/pages/store.ts";
import { withoutRefs } from "#/modules/pages/text.ts";
import { postOperations } from "#/modules/posts/operations.ts";
import { saySession, sessionChanged } from "#/modules/sessions/messages.ts";
import {
	type Membership,
	visibleChannel,
} from "#/modules/workspaces/permissions.ts";

export type Run = typeof agentRun.$inferSelect;
type Inputs = ContractInputs["agents"];

const minute = 60_000;
const leaseTime = 5 * minute;
// An agent whose computer was off must not answer old questions all at once.
const patience = 60 * minute;
// A session is its owner's own work list, so it waits for the computer.
const sessionPatience = 24 * 60 * minute;
export const oldest = (now: number) =>
	sql`${now} - case when ${agentRun.sessionId} is null then ${patience} else ${sessionPatience} end`;
// Work that may have changed files is never repeated on its own.
const maxAttempts = sql`case when ${agentRun.trusted} then 1 else 2 end`;
// A sleeping computer picks its work up again when it wakes.
const grace = sql`case when ${agentRun.trusted} then ${15 * minute} else 0 end`;
const longestRun = 4 * 60 * minute;
const working = "👀";

// Both people are read again for every step, because a run can outlive a
// membership, an agent or a role.
export async function parties({ core, workspace }: WorkspaceScope, run: Run) {
	const rows = await core
		.select({
			memberId: organizationMember.id,
			memberRole: organizationMember.role,
			userId: user.id,
			name: user.name,
			image: user.image,
			kind: user.agentKind,
			ownerId: user.agentOwnerId,
		})
		.from(organizationMember)
		.innerJoin(user, eq(user.id, organizationMember.userId))
		.where(
			and(
				eq(organizationMember.organizationId, workspace.id),
				inArray(organizationMember.id, [run.agentId, run.callerId]),
			),
		);
	const agent = rows.find((row) => row.memberId === run.agentId);
	const caller = rows.find((row) => row.memberId === run.callerId);
	const kind = runnableKinds.find((value) => value === agent?.kind);
	if (!agent || !caller || !kind || agent.ownerId !== workspace.memberId)
		return null;
	return { agent: { ...agent, kind }, caller };
}

export type Parties = NonNullable<Awaited<ReturnType<typeof parties>>>;

// Only channels that the owner, the caller and the agent can all read. Others
// see the answer, so a run in a channel also leaves out other private ones.
export function reachOf(
	{ db, workspace }: WorkspaceScope,
	run: Run,
	{ agent, caller }: Parties,
): Reach | null {
	// Only the owner reads a session, so it reaches as far as they do.
	const readers: Membership[] = run.sessionId
		? [workspace]
		: [workspace, agent, caller];
	const rows = db
		.select({
			id: organizationChannel.id,
			name: organizationChannel.name,
			slug: organizationChannel.slug,
			restricted: organizationChannel.restricted,
		})
		.from(organizationChannel)
		.where(and(...readers.map(visibleChannel)))
		.all();
	const channels = (keep: (row: (typeof rows)[number]) => boolean) =>
		new Map(rows.filter(keep).map((row) => [row.id, row]));
	if (!run.postId) return { channels: channels(() => true), home: null };
	const asked = db
		.select({ channelId: post.channelId })
		.from(post)
		.where(and(eq(post.id, run.postId), ne(post.authorId, "")))
		.get();
	const home = rows.find((row) => row.id === asked?.channelId);
	if (!home) return null;
	return {
		channels: channels((row) => !row.restricted || row.id === home.id),
		home,
	};
}

export type Asked = Pick<
	AgentRun,
	| "place"
	| "channel"
	| "conversation"
	| "history"
	| "shortened"
	| "request"
	| "requestPost"
	| "requestMark"
	| "checkpoint"
	| "related"
	| "memory"
> & { unreadBefore: PostId | null };

// A thread is worth a page once reading it again costs more than the page.
const longThread = { messages: 10, length: 3000 };

function askedInThread(
	{ db }: WorkspaceScope,
	id: PostId,
	reach: Reach & { home: NonNullable<Reach["home"]> },
): Asked | null {
	const asked = db
		.select({ rootId: post.rootId, body: post.body })
		.from(post)
		.where(eq(post.id, id))
		.get();
	if (!asked) return null;
	const { home } = reach;
	const known = asked.rootId
		? threadPage(db, reach, asked.rootId, home.id)
		: null;
	const checkpoint = known && known.coversUntil < id ? known : null;
	const part = asked.rootId
		? threadPart(db, asked.rootId, {
				before: id,
				after: checkpoint?.coversUntil,
			})
		: { messages: [], oldest: null, earlier: false };
	const length = part.messages.reduce((sum, { body }) => sum + body.length, 0);
	const channel = channelPage(db, reach, home.id);
	const found = searchPages(db, reach, asked.body);
	return {
		place: "channel",
		channel: home.name,
		conversation: asked.rootId ?? id,
		request: asked.body,
		requestPost: refOf(id),
		requestMark: refOf(id),
		history: part.messages,
		shortened: part.earlier,
		unreadBefore: part.earlier ? part.oldest : null,
		checkpoint: checkpoint?.page ?? null,
		related: [
			...(channel ? [{ key: channel.key, title: channel.title }] : []),
			...found.filter(
				({ key }) => key !== channel?.key && key !== checkpoint?.page.key,
			),
		],
		memory:
			part.messages.length >= longThread.messages || length >= longThread.length
				? "thread-and-topics"
				: "topics",
	};
}

function askedDirectly(
	{ db }: WorkspaceScope,
	id: NonNullable<Run["messageId"]>,
	{ agent, caller }: Parties,
	reach: Reach,
): Asked | null {
	const [asked, ...before] = db
		.select({
			id: directMessage.id,
			sender: directMessage.senderId,
			body: directMessage.body,
			createdAt: directMessage.createdAt,
		})
		.from(directMessage)
		.where(
			and(
				eq(
					directMessage.conversation,
					conversationKey(caller.memberId, agent.memberId),
				),
				lte(directMessage.id, id),
			),
		)
		.orderBy(desc(directMessage.id))
		.limit(maxHistory + 2)
		.all();
	if (!asked) return null;
	const kept = fitting(before);
	return {
		place: "direct",
		channel: null,
		conversation: "direct",
		request: asked.body,
		requestPost: null,
		requestMark: refOf(asked.id),
		history: kept.map(({ id, sender, body, createdAt }) => ({
			mark: refOf(id),
			at: when(createdAt),
			author: sender === agent.memberId ? agent.name : caller.name,
			body,
		})),
		shortened: kept.length < before.length,
		unreadBefore: null,
		checkpoint: null,
		related: searchPages(db, reach, asked.body),
		memory: null,
	};
}

function askedInSession(
	{ db }: WorkspaceScope,
	id: string,
	reach: Reach,
): Asked | null {
	const asked = db
		.select()
		.from(sessionMessage)
		.where(eq(sessionMessage.id, id))
		.get();
	if (!asked) return null;
	const before = db
		.select()
		.from(sessionMessage)
		.where(
			and(
				eq(sessionMessage.sessionId, asked.sessionId),
				lt(sessionMessage.id, id),
			),
		)
		.orderBy(desc(sessionMessage.id))
		.limit(maxHistory + 1)
		.all();
	const kept = fitting(before);
	return {
		place: "session",
		channel: null,
		conversation: asked.sessionId,
		request: asked.body,
		requestPost: null,
		requestMark: refOf(id),
		history: kept.map(({ id, authorName, body, createdAt }) => ({
			mark: refOf(id),
			at: when(createdAt),
			author: authorName,
			body,
		})),
		shortened: kept.length < before.length,
		unreadBefore: null,
		checkpoint: null,
		related: searchPages(db, reach, asked.body),
		// Pages cite messages that others can read. These are private.
		memory: null,
	};
}

function question(
	scope: WorkspaceScope,
	run: Run,
	people: Parties,
): Asked | null {
	const reach = reachOf(scope, run, people);
	if (!reach) return null;
	const { home } = reach;
	if (run.sessionMessageId)
		return askedInSession(scope, run.sessionMessageId, reach);
	if (run.postId)
		return home ? askedInThread(scope, run.postId, { ...reach, home }) : null;
	return run.messageId
		? askedDirectly(scope, run.messageId, people, reach)
		: null;
}

// The agent acts with its own membership, so its reply passes the same checks
// as any member's.
export function actingAs(
	scope: WorkspaceScope,
	{ agent }: Parties,
): WorkspaceScope {
	return {
		...scope,
		workspace: {
			...scope.workspace,
			memberId: agent.memberId,
			memberRole: agent.memberRole,
		},
		user: {
			id: agent.userId,
			name: agent.name,
			email: "",
			image: agent.image,
			agent: agent.kind,
		},
	};
}

function showWorking(
	scope: WorkspaceScope,
	run: Run,
	people: Parties,
	active: boolean,
) {
	if (run.sessionId) return sessionChanged(scope, run.ownerId, run.sessionId);
	if (!run.postId) return;
	postOperations.react(actingAs(scope, people), {
		organizationId: scope.workspace.id,
		postId: run.postId,
		emoji: working,
		active,
	});
}

// A computer that stopped mid-answer twice leaves its caller waiting.
async function closeAbandoned(scope: WorkspaceScope) {
	const { db, workspace } = scope;
	const now = Date.now();
	const abandoned = db
		.update(agentRun)
		.set({ state: "done", endedAt: now })
		.where(
			and(
				eq(agentRun.ownerId, workspace.memberId),
				eq(agentRun.state, "running"),
				sql`${agentRun.leaseUntil} + ${grace} <= ${now}`,
				or(
					gte(agentRun.attempts, maxAttempts),
					sql`${agentRun.createdAt} <= ${oldest(now)}`,
				),
			),
		)
		.returning()
		.all();
	for (const run of abandoned) {
		const people = await parties(scope, run);
		if (people && reachOf(scope, run, people))
			await publish(scope, run, people, { outcome: "failed" });
	}
}

export async function claim(
	scope: WorkspaceScope,
	_input: Inputs["claimRun"],
): Promise<AgentRun | null> {
	const { db, workspace } = scope;
	await closeAbandoned(scope);
	for (;;) {
		const now = Date.now();
		const waiting = and(
			eq(agentRun.ownerId, workspace.memberId),
			or(
				eq(agentRun.state, "queued"),
				and(
					eq(agentRun.state, "running"),
					eq(agentRun.trusted, false),
					lte(agentRun.leaseUntil, now),
				),
			),
			lt(agentRun.attempts, maxAttempts),
			sql`${agentRun.createdAt} > ${oldest(now)}`,
		);
		const next = db
			.select()
			.from(agentRun)
			.where(waiting)
			.orderBy(asc(agentRun.id))
			.get();
		if (!next) return null;
		const people = await parties(scope, next);
		const asked = people && question(scope, next, people);
		const same = and(eq(agentRun.id, next.id), waiting);
		if (!people || !asked) {
			db.update(agentRun).set({ state: "done" }).where(same).run();
			continue;
		}
		const lease = crypto.randomUUID();
		const claimed = db
			.update(agentRun)
			.set({
				state: "running",
				startedAt: now,
				lease,
				leaseUntil: now + leaseTime,
				attempts: next.attempts + 1,
				toolCalls: 0,
				unreadBefore: asked.unreadBefore,
			})
			.where(same)
			.returning()
			.get();
		if (!claimed) continue;
		showWorking(scope, claimed, people, true);
		const others = await colleagues(
			scope,
			claimed,
			reachOf(scope, claimed, people)?.home ?? null,
		);
		const { agent, caller } = people;
		const { unreadBefore: _, ...given } = asked;
		return {
			id: claimed.id,
			lease,
			agent: {
				memberId: agent.memberId,
				name: agent.name,
				kind: agent.kind,
			},
			caller: { name: caller.name },
			trusted: claimed.trusted,
			reason: claimed.reason,
			colleagues: others.map(({ name, mine }) => ({ name, mine })),
			...given,
		};
	}
}

const notices = {
	failed: "I couldn’t finish this. Ask me again to retry.",
	stopped: "I was stopped before I finished.",
};

async function publish(
	scope: WorkspaceScope,
	run: Run,
	people: Parties,
	result: AgentRunResult,
) {
	showWorking(scope, run, people, false);
	if (result.outcome === "quiet") return reportBack(scope, run, sourceOf(run));
	const body =
		result.outcome === "answered"
			? withoutRefs(result.body) || "Done."
			: notices[result.outcome];
	reportBack(scope, run, await speak(scope, run, people, body));
}

function sourceOf({
	postId,
	messageId,
	sessionMessageId,
	sessionId,
}: Run): Source {
	if (postId) return { postId };
	if (messageId) return { messageId };
	if (sessionMessageId && sessionId) return { sessionMessageId, sessionId };
	throw new Error("This run has no source.");
}

// Posts the agent's words where it was asked.
export async function speak(
	scope: WorkspaceScope,
	run: Run,
	people: Parties,
	body: string,
): Promise<Source> {
	const agent = actingAs(scope, people);
	if (run.postId)
		return {
			postId: await say(agent, { kind: "reply", parentId: run.postId }, body),
		};
	if (run.sessionId)
		return {
			sessionId: run.sessionId,
			sessionMessageId: await saySession(agent, run, body),
		};
	return {
		messageId: await dmOperations.send(agent, {
			organizationId: scope.workspace.id,
			peerId: run.callerId,
			clientId: run.id,
			body,
		}),
	};
}

// Tags in an agent's words are real tags: people are notified, and each links
// to its profile. They never start an agent.
export async function say(
	agent: WorkspaceScope,
	target: PostTarget,
	body: string,
) {
	const channelId =
		target.kind === "channel"
			? target.channelId
			: agent.db
					.select({ id: post.channelId })
					.from(post)
					.where(eq(post.id, target.parentId))
					.get()?.id;
	const people =
		channelId && body.includes("@")
			? await channelPeople(agent, channelId, { body })
			: [];
	return postOperations.create(agent, {
		target,
		body,
		mentions: people.filter(
			(person) =>
				person.memberId !== agent.workspace.memberId &&
				includesMention(body, person),
		),
		attachments: [],
	});
}

// Long work keeps its lease. This fails once the request is gone, which tells
// the computer to stop.
export async function keep(scope: WorkspaceScope, data: Inputs["keepRun"]) {
	const { db, workspace } = scope;
	const now = Date.now();
	const run = db
		.update(agentRun)
		.set({ leaseUntil: now + leaseTime })
		.where(
			and(
				eq(agentRun.id, data.id),
				eq(agentRun.ownerId, workspace.memberId),
				eq(agentRun.lease, data.lease),
				ne(agentRun.state, "queued"),
				gt(agentRun.createdAt, now - longestRun),
			),
		)
		.returning()
		.get();
	const people = run && (await parties(scope, run));
	if (!people || !reachOf(scope, run, people))
		throw appError("MESSAGE_CONFLICT", 409, "This request is no longer open.");
}

// What a session shows while its agent works.
export function report(scope: WorkspaceScope, data: Inputs["reportSteps"]) {
	const { db, workspace } = scope;
	const held = and(
		eq(agentRun.id, data.id),
		eq(agentRun.ownerId, workspace.memberId),
		eq(agentRun.lease, data.lease),
		eq(agentRun.state, "running"),
	);
	const run = db.select().from(agentRun).where(held).get();
	if (!run?.sessionId)
		throw appError("MESSAGE_CONFLICT", 409, "This request is no longer open.");
	const steps = data.steps.slice(0, maxSteps - run.steps.length);
	if (!steps.length) return;
	db.update(agentRun)
		.set({ steps: [...run.steps, ...steps] })
		.where(held)
		.run();
	scope.showSteps(run.ownerId, {
		sessionId: run.sessionId,
		runId: run.id,
		from: run.steps.length,
		steps,
	});
}

export async function finish(scope: WorkspaceScope, data: Inputs["finishRun"]) {
	const { db, workspace } = scope;
	const held = () =>
		and(
			eq(agentRun.id, data.id),
			eq(agentRun.ownerId, workspace.memberId),
			eq(agentRun.state, "running"),
			eq(agentRun.lease, data.lease),
		);
	const gone = () =>
		appError("MESSAGE_CONFLICT", 409, "This request is no longer open.");
	const run = db.select().from(agentRun).where(held()).get();
	if (!run) throw gone();
	const people = await parties(scope, run);
	const readable = people && reachOf(scope, run, people);
	// Closing the run first means a retried request can never post twice.
	const closed = db
		.update(agentRun)
		.set({ state: "done", endedAt: Date.now() })
		.where(held())
		.returning()
		.get();
	if (!closed || !people || !readable) throw gone();
	await publish(scope, run, people, data.result);
}
