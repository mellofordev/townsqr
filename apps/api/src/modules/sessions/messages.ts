import { includesMention, type Mention } from "@townsqr/contract/posts";
import { eq } from "drizzle-orm";
import { uuidv7 } from "uuidv7";
import { organizationMember, user } from "#/db/schema/core.ts";
import { agentSession, sessionMessage } from "#/db/schema/workspace.ts";
import type { WorkspaceScope } from "#/engine/scope.ts";

export function sessionChanged(
	{ record }: Pick<WorkspaceScope, "record">,
	memberId: string,
	sessionId: string,
) {
	record({ kind: "session.changed", memberId, sessionId });
}

type Draft = {
	sessionId: string;
	ownerId: string;
	body: string;
	mentions: Mention[];
	runId?: string;
};

// Writes as whoever the scope acts for: the owner, or one of their agents.
export function addMessage(scope: WorkspaceScope, draft: Draft) {
	const { db, workspace, user: author } = scope;
	const { ownerId, ...message } = draft;
	const id = uuidv7();
	const now = Date.now();
	db.insert(sessionMessage)
		.values({
			id,
			...message,
			authorId: workspace.memberId,
			authorName: author.name,
			createdAt: now,
		})
		.run();
	db.update(agentSession)
		.set({
			activeAt: now,
			...(workspace.memberId === ownerId && { readAt: now }),
		})
		.where(eq(agentSession.id, message.sessionId))
		.run();
	sessionChanged(scope, ownerId, message.sessionId);
	return id;
}

export async function saySession(
	agent: WorkspaceScope,
	run: { id: string; ownerId: string; sessionId: string | null },
	body: string,
) {
	const { sessionId, ownerId } = run;
	if (!sessionId) throw new Error("This run belongs to no session.");
	const people = body.includes("@")
		? await agent.core
				.select({
					memberId: organizationMember.id,
					name: user.name,
					ownerId: user.agentOwnerId,
				})
				.from(organizationMember)
				.innerJoin(user, eq(user.id, organizationMember.userId))
				.where(eq(organizationMember.organizationId, agent.workspace.id))
		: [];
	const mentions = people
		.filter(
			(person) =>
				(person.memberId === ownerId || person.ownerId === ownerId) &&
				person.memberId !== agent.workspace.memberId &&
				includesMention(body, person),
		)
		.map(({ memberId, name }) => ({ memberId, name }));
	return addMessage(agent, {
		sessionId,
		ownerId,
		body,
		mentions,
		runId: run.id,
	});
}
