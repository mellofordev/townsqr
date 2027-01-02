import { runnableKinds } from "@townsqr/contract/agent-runs";
import { and, count, eq } from "drizzle-orm";
import { uuidv7 } from "uuidv7";
import { organizationMember, user } from "#/db/schema/core.ts";
import { agentRun } from "#/db/schema/workspace.ts";
import { channelAccess } from "#/engine/changes.ts";
import type { WorkspaceScope } from "#/engine/scope.ts";
import type { Source } from "#/modules/agents/calls.ts";
import type { Reach } from "#/modules/pages/store.ts";

type Run = typeof agentRun.$inferSelect;

// One request may not grow into endless work.
const maxDepth = 3;
const maxRuns = 16;

// The other agents in this channel, with the asking agent's own team first. A
// session is private, so only that team can join it.
export async function colleagues(
	{ core, db, workspace }: WorkspaceScope,
	run: Run,
	home: Reach["home"],
) {
	if (!run.trusted || !(home || run.sessionId)) return [];
	const rows = await core
		.select({
			memberId: organizationMember.id,
			name: user.name,
			kind: user.agentKind,
			ownerId: user.agentOwnerId,
		})
		.from(organizationMember)
		.innerJoin(user, eq(user.id, organizationMember.userId))
		.where(eq(organizationMember.organizationId, workspace.id));
	const canRead = channelAccess(db);
	return rows
		.flatMap(({ kind, ownerId, ...agent }) =>
			ownerId &&
			runnableKinds.some((value) => value === kind) &&
			agent.memberId !== run.agentId &&
			(home
				? canRead({ memberId: agent.memberId, manager: false }, home.id)
				: ownerId === run.ownerId)
				? [{ ...agent, ownerId, mine: ownerId === run.ownerId }]
				: [],
		)
		.sort((a, b) => Number(b.mine) - Number(a.mine));
}

export type Colleague = Awaited<ReturnType<typeof colleagues>>[number];

export function handoverProblem({ db }: Pick<WorkspaceScope, "db">, run: Run) {
	if (run.depth >= maxDepth)
		return "This task was already passed on several times. Finish it yourself.";
	const runs =
		db
			.select({ count: count() })
			.from(agentRun)
			.where(eq(agentRun.chainId, run.chainId ?? run.id))
			.get()?.count ?? 0;
	return runs >= maxRuns
		? "Agents have taken enough turns on this request. Finish with what you have."
		: null;
}

// The owner's trust passes only between the owner's own agents.
export function handOver(
	{ db, wakeAgents }: WorkspaceScope,
	run: Run,
	to: Colleague,
	source: Source,
) {
	db.insert(agentRun)
		.values({
			id: uuidv7(),
			agentId: to.memberId,
			ownerId: to.ownerId,
			callerId: run.agentId,
			...source,
			trusted: run.trusted && to.mine,
			parentId: run.id,
			chainId: run.chainId ?? run.id,
			depth: run.depth + 1,
			createdAt: Date.now(),
		})
		.run();
	wakeAgents([to.ownerId]);
}

// Starts the agent that asked, once this one has nothing outstanding itself.
export function reportBack(
	{ db, wakeAgents }: WorkspaceScope,
	run: Run,
	source: Source,
) {
	if (!run.parentId) return;
	const asked = db
		.select({ id: agentRun.id })
		.from(agentRun)
		.where(
			and(
				eq(agentRun.chainId, run.chainId ?? run.id),
				eq(agentRun.parentId, run.id),
			),
		)
		.get();
	if (asked) return;
	const parent = db
		.select()
		.from(agentRun)
		.where(eq(agentRun.id, run.parentId))
		.get();
	if (!parent || handoverProblem({ db }, { ...run, depth: 0 })) return;
	db.insert(agentRun)
		.values({
			id: uuidv7(),
			agentId: parent.agentId,
			ownerId: parent.ownerId,
			callerId: run.agentId,
			...source,
			trusted: parent.trusted && parent.ownerId === run.ownerId,
			reason: "returned",
			parentId: parent.parentId,
			chainId: run.chainId,
			depth: parent.depth,
			createdAt: Date.now(),
		})
		.onConflictDoNothing()
		.run();
	wakeAgents([parent.ownerId]);
}
