import { runnableKinds, type runReasons } from "@townsqr/contract/agent-runs";
import type { MessageId, PostId } from "@townsqr/contract/model";
import { and, eq, inArray, isNotNull, or } from "drizzle-orm";
import { uuidv7 } from "uuidv7";
import { organizationMember, user } from "#/db/schema/core.ts";
import { agentRun, post } from "#/db/schema/workspace.ts";
import type { WorkspaceScope } from "#/engine/scope.ts";

export type Called = {
	agentId: string;
	ownerId: string;
	reason: (typeof runReasons)[number];
};
export type Source =
	| { postId: PostId }
	| { messageId: MessageId }
	| { sessionMessageId: string; sessionId: string };

// People start an agent by tagging it, and its owner also by replying to it.
// An agent's own messages never start another one, so two agents cannot keep
// each other running. They hand over work with a tool instead.
export async function calledAgents(
	{ core, db, workspace, user: author }: WorkspaceScope,
	message: { mentioned: readonly string[]; replyingTo?: PostId | null },
): Promise<Called[]> {
	if (author.agent) return [];
	const { mentioned, replyingTo } = message;
	const parent = replyingTo
		? db
				.select({ authorId: post.authorId })
				.from(post)
				.where(eq(post.id, replyingTo))
				.get()
		: undefined;
	const answered = parent?.authorId === author.id ? "" : parent?.authorId;
	if (!mentioned.length && !answered) return [];
	const rows = await core
		.select({
			agentId: organizationMember.id,
			ownerId: user.agentOwnerId,
			userId: user.id,
		})
		.from(organizationMember)
		.innerJoin(user, eq(user.id, organizationMember.userId))
		.where(
			and(
				eq(organizationMember.organizationId, workspace.id),
				or(
					mentioned.length
						? inArray(organizationMember.id, [...mentioned])
						: undefined,
					answered ? eq(user.id, answered) : undefined,
				),
				inArray(user.agentKind, [...runnableKinds]),
				isNotNull(user.agentOwnerId),
			),
		);
	const tagged = rows.filter((row) => mentioned.includes(row.agentId));
	const called = tagged.length
		? tagged
		: rows.filter((row) => row.ownerId === workspace.memberId);
	return called.flatMap(({ agentId, ownerId }) =>
		ownerId
			? [{ agentId, ownerId, reason: tagged.length ? "asked" : "replied" }]
			: [],
	);
}

// Call in the same synchronous turn as the message, so they commit together.
export function callAgents(
	{ db, workspace, wakeAgents }: WorkspaceScope,
	agents: readonly Called[],
	source: Source,
) {
	if (!agents.length) return;
	for (const agent of agents) {
		const id = uuidv7();
		db.insert(agentRun)
			.values({
				id,
				...agent,
				...source,
				callerId: workspace.memberId,
				trusted: agent.ownerId === workspace.memberId,
				chainId: id,
				createdAt: Date.now(),
			})
			.run();
	}
	wakeAgents(agents.map((agent) => agent.ownerId));
}
