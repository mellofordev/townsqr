import { runnableKinds } from "@townsqr/contract/agent-runs";
import type { AgentKind } from "@townsqr/contract/agents";
import type { ContractInputs } from "@townsqr/contract/contract";
import { includesMention } from "@townsqr/contract/posts";
import { plainText } from "@townsqr/contract/rich-text";
import type {
	ActiveRun,
	Session,
	SessionDetail,
	SessionMessage,
} from "@townsqr/contract/sessions";
import { and, asc, desc, eq, inArray, ne, or, sql } from "drizzle-orm";
import { appError } from "#/core/errors.ts";
import { organizationMember, user } from "#/db/schema/core.ts";
import {
	agentRun,
	agentSession,
	sessionMessage,
} from "#/db/schema/workspace.ts";
import type { WorkspaceScope } from "#/engine/scope.ts";
import { avatarFor } from "#/modules/account/avatar-url.ts";
import { callAgents } from "#/modules/agents/calls.ts";
import { actingAs, oldest, parties } from "#/modules/agents/runs.ts";
import {
	addMessage,
	saySession,
	sessionChanged,
} from "#/modules/sessions/messages.ts";

type Inputs = ContractInputs["sessions"];
type Row = typeof agentSession.$inferSelect;

const maxSessions = 200;

const missing = () =>
	appError("SESSION_NOT_FOUND", 404, "This session is unavailable.");

const mine = ({ workspace }: WorkspaceScope, id: string) =>
	and(eq(agentSession.id, id), eq(agentSession.ownerId, workspace.memberId));

function open(scope: WorkspaceScope, id: string) {
	const row = scope.db.select().from(agentSession).where(mine(scope, id)).get();
	if (!row) throw missing();
	return row;
}

// The owner and the agents of theirs that a computer can run.
async function team({ core, workspace }: WorkspaceScope) {
	const rows = await core
		.select({
			memberId: organizationMember.id,
			name: user.name,
			image: user.image,
			kind: user.agentKind,
		})
		.from(organizationMember)
		.innerJoin(user, eq(user.id, organizationMember.userId))
		.where(
			and(
				eq(organizationMember.organizationId, workspace.id),
				or(
					eq(organizationMember.id, workspace.memberId),
					eq(user.agentOwnerId, workspace.memberId),
				),
			),
		);
	const runs = (kind: AgentKind | null) =>
		runnableKinds.some((value) => value === kind);
	return {
		people: new Map(rows.map((row) => [row.memberId, row])),
		agents: rows.filter((row) => runs(row.kind)),
	};
}

const openRuns = (now: number) =>
	and(
		ne(agentRun.state, "done"),
		or(
			eq(agentRun.state, "running"),
			sql`${agentRun.createdAt} > ${oldest(now)}`,
		),
	);

function present(row: Row, states: ReadonlySet<string>): Session {
	let state: Session["state"] = "idle";
	if (states.has("running")) state = "working";
	else if (states.has("queued")) state = "waiting";
	return {
		id: row.id,
		title: row.title,
		project: row.project,
		agentId: row.agentId,
		activeAt: row.activeAt,
		unread: row.activeAt > row.readAt,
		state,
	};
}

function list(scope: WorkspaceScope): Session[] {
	const { db, workspace } = scope;
	const rows = db
		.select()
		.from(agentSession)
		.where(eq(agentSession.ownerId, workspace.memberId))
		.orderBy(desc(agentSession.activeAt))
		.limit(maxSessions)
		.all();
	const states = new Map<string, Set<string>>();
	for (const run of db
		.selectDistinct({ sessionId: agentRun.sessionId, state: agentRun.state })
		.from(agentRun)
		.where(and(eq(agentRun.ownerId, workspace.memberId), openRuns(Date.now())))
		.all()) {
		if (!run.sessionId) continue;
		const known = states.get(run.sessionId) ?? new Set();
		states.set(run.sessionId, known.add(run.state));
	}
	return rows.map((row) => present(row, states.get(row.id) ?? new Set()));
}

async function get(
	scope: WorkspaceScope,
	data: Inputs["get"],
): Promise<SessionDetail> {
	const { db, workspace } = scope;
	open(scope, data.sessionId);
	const { people } = await team(scope);
	// Read after the lookup, so the page is never older than its own event.
	const row = open(scope, data.sessionId);
	const rows = db
		.select({
			id: sessionMessage.id,
			authorId: sessionMessage.authorId,
			authorName: sessionMessage.authorName,
			body: sessionMessage.body,
			mentions: sessionMessage.mentions,
			createdAt: sessionMessage.createdAt,
			runId: agentRun.id,
			startedAt: agentRun.startedAt,
			endedAt: agentRun.endedAt,
			steps: sql<number>`coalesce(json_array_length(${agentRun.steps}), 0)`,
		})
		.from(sessionMessage)
		.leftJoin(
			agentRun,
			and(eq(agentRun.id, sessionMessage.runId), eq(agentRun.state, "done")),
		)
		.where(eq(sessionMessage.sessionId, row.id))
		.orderBy(desc(sessionMessage.id))
		.limit(data.limit + 1)
		.all();
	const shown = rows.slice(0, data.limit).reverse();
	// Work belongs to the last thing an agent said in that run.
	const last = new Map(shown.map((message) => [message.runId, message.id]));
	const messages = shown.map((message): SessionMessage => {
		const author = people.get(message.authorId);
		const { runId, startedAt, endedAt, steps } = message;
		return {
			id: message.id,
			author: {
				memberId: message.authorId,
				name: author?.name ?? message.authorName,
				agent: author?.kind ?? undefined,
				...avatarFor(message.authorId, author?.image),
			},
			mine: message.authorId === workspace.memberId,
			body: message.body,
			mentions: message.mentions,
			createdAt: message.createdAt,
			...(runId &&
				startedAt &&
				endedAt &&
				last.get(runId) === message.id && {
					work: { runId, steps, duration: Math.max(0, endedAt - startedAt) },
				}),
		};
	});
	const active = db
		.select({
			id: agentRun.id,
			agentId: agentRun.agentId,
			state: agentRun.state,
			startedAt: agentRun.startedAt,
			steps: agentRun.steps,
		})
		.from(agentRun)
		.where(and(eq(agentRun.sessionId, row.id), openRuns(Date.now())))
		.orderBy(asc(agentRun.id))
		.all();
	const runs = active.map(
		({ state, startedAt, ...run }): ActiveRun => ({
			...run,
			startedAt: state === "running" ? startedAt : null,
		}),
	);
	return {
		...present(row, new Set(active.map((run) => run.state))),
		messages,
		earlier: rows.length > data.limit,
		runs,
	};
}

// A message goes to the agents it tags, or to the session's own agent.
async function deliver(
	scope: WorkspaceScope,
	row: Pick<Row, "id" | "agentId">,
	data: Pick<Inputs["send"], "body" | "mentions">,
	write: () => void = () => {},
) {
	const { workspace } = scope;
	const { agents } = await team(scope);
	const tagged = data.mentions.filter((person) =>
		includesMention(data.body, person),
	);
	const wanted = tagged.length
		? tagged.map((person) => person.memberId)
		: [row.agentId];
	const called = agents.filter((agent) => wanted.includes(agent.memberId));
	if (!called.length)
		throw appError(
			"MEMBER_NOT_FOUND",
			404,
			"This agent can’t work from your computer. Tag another one.",
		);
	write();
	const sessionMessageId = addMessage(scope, {
		sessionId: row.id,
		ownerId: workspace.memberId,
		body: data.body,
		mentions: called
			.filter((agent) => includesMention(data.body, agent))
			.map(({ memberId, name }) => ({ memberId, name })),
	});
	callAgents(
		scope,
		called.map(({ memberId }) => ({
			agentId: memberId,
			ownerId: workspace.memberId,
			reason: "asked",
		})),
		{ sessionMessageId, sessionId: row.id },
	);
}

function titleOf(body: string) {
	const [line = ""] = plainText(body).trim().split("\n");
	// A first sentence says enough, unless it is only a greeting.
	const [sentence = line] = line.match(/^.{12,}?[.!?](?=\s)/u) ?? [];
	const words = Array.from(sentence.trim().replace(/\.$/, ""));
	return words.length > 80
		? `${words.slice(0, 79).join("").trimEnd()}…`
		: words.join("") || "New session";
}

async function start(scope: WorkspaceScope, data: Inputs["start"]) {
	const { db, workspace } = scope;
	const { sessionId: id, agentId, project } = data;
	await deliver(scope, { id, agentId }, data, () => {
		const now = Date.now();
		const created = db
			.insert(agentSession)
			.values({
				id,
				agentId,
				project,
				ownerId: workspace.memberId,
				title: titleOf(data.body),
				createdAt: now,
				activeAt: now,
				readAt: now,
			})
			.onConflictDoNothing()
			.returning({ id: agentSession.id })
			.get();
		if (!created)
			throw appError("MESSAGE_CONFLICT", 409, "This session already exists.");
	});
}

async function send(scope: WorkspaceScope, data: Inputs["send"]) {
	const row = open(scope, data.sessionId);
	await deliver(scope, row, data, () => void open(scope, row.id));
}

function change(
	scope: WorkspaceScope,
	id: string,
	values: Partial<Pick<Row, "title" | "project" | "readAt">>,
) {
	const changed = scope.db
		.update(agentSession)
		.set(values)
		.where(mine(scope, id))
		.returning({ id: agentSession.id })
		.get();
	if (!changed) throw missing();
	sessionChanged(scope, scope.workspace.memberId, id);
}

const rename = (scope: WorkspaceScope, data: Inputs["rename"]) =>
	change(scope, data.sessionId, { title: data.title });

const setProject = (scope: WorkspaceScope, data: Inputs["setProject"]) =>
	change(scope, data.sessionId, { project: data.project });

function markRead(scope: WorkspaceScope, data: Inputs["markRead"]) {
	const row = open(scope, data.sessionId);
	if (row.activeAt > row.readAt)
		change(scope, row.id, { readAt: row.activeAt });
}

// Ends the work here first, so it stops even if the computer is unreachable.
function endRuns(scope: WorkspaceScope, sessionId: string) {
	const { db, workspace } = scope;
	const ended = db
		.update(agentRun)
		.set({ state: "done", lease: null, endedAt: Date.now() })
		.where(
			and(
				eq(agentRun.sessionId, sessionId),
				inArray(agentRun.state, ["queued", "running"]),
			),
		)
		.returning()
		.all();
	if (ended.length)
		scope.stopAgents(
			workspace.memberId,
			ended.map((run) => run.id),
		);
	return ended.filter((run) => run.startedAt !== null);
}

async function stop(scope: WorkspaceScope, data: Inputs["stop"]) {
	const row = open(scope, data.sessionId);
	const working = endRuns(scope, row.id);
	sessionChanged(scope, row.ownerId, row.id);
	for (const run of working) {
		const people = await parties(scope, run);
		if (people)
			await saySession(
				actingAs(scope, people),
				run,
				"I was stopped before I finished.",
			);
	}
}

function remove(scope: WorkspaceScope, data: Inputs["remove"]) {
	const row = open(scope, data.sessionId);
	endRuns(scope, row.id);
	scope.db.delete(agentSession).where(eq(agentSession.id, row.id)).run();
	sessionChanged(scope, row.ownerId, row.id);
}

function steps({ db, workspace }: WorkspaceScope, data: Inputs["steps"]) {
	return (
		db
			.select({ steps: agentRun.steps })
			.from(agentRun)
			.where(
				and(
					eq(agentRun.id, data.runId),
					eq(agentRun.ownerId, workspace.memberId),
				),
			)
			.get()?.steps ?? []
	);
}

export const sessionOperations = {
	list,
	get,
	start,
	send,
	rename,
	setProject,
	markRead,
	stop,
	remove,
	steps,
};
