import type { ContractInputs } from "@townsqr/contract/contract";
import type { DirectTarget } from "@townsqr/contract/direct-messages";
import type { Role } from "@townsqr/contract/model";
import { and, desc, eq, lt, sql } from "drizzle-orm";
import { appError } from "#/core/errors.ts";
import { newMessageId } from "#/core/ids.ts";
import { organizationMember, user } from "#/db/schema/core.ts";
import { directMessage } from "#/db/schema/workspace.ts";
import type { WorkspaceScope } from "#/engine/scope.ts";
import { avatarFor } from "#/modules/account/avatar-url.ts";
import { readPresence } from "#/modules/account/presence.ts";
import { callAgents, calledAgents } from "#/modules/agents/calls.ts";
import { workspacePeople } from "#/modules/members/people.ts";
import { notify } from "#/modules/notifications/notify.ts";

type Inputs = ContractInputs["dms"];

// The caller supplies only the other end. Even an owner cannot choose the
// viewer, and a new membership cannot inherit a former member's history.
export function conversationKey(viewer: string, peer: string | null) {
	return JSON.stringify([viewer, peer ?? viewer].sort());
}

async function openConversation(
	{ core, workspace }: WorkspaceScope,
	data: DirectTarget,
) {
	const senderId = workspace.memberId;
	const recipientId = data.peerId ?? senderId;
	let recipientRole: Role | null = null;
	if (recipientId !== senderId) {
		const member = await core
			.select({
				id: organizationMember.id,
				role: organizationMember.role,
				agentOwnerId: user.agentOwnerId,
			})
			.from(organizationMember)
			.innerJoin(user, eq(user.id, organizationMember.userId))
			.where(
				and(
					eq(organizationMember.id, recipientId),
					eq(organizationMember.organizationId, workspace.id),
				),
			)
			.get();
		if (!member) throw appError("MEMBER_NOT_FOUND", 404, "Member unavailable.");
		// An agent works for its owner. Everyone else tags it in a channel.
		if (member.agentOwnerId && member.agentOwnerId !== senderId)
			throw appError(
				"WORKSPACE_FORBIDDEN",
				403,
				"Only its owner can message this agent. Tag it in a channel instead.",
			);
		recipientRole = member.role;
	}
	return {
		senderId,
		recipientId,
		recipientRole,
		conversation: conversationKey(senderId, recipientId),
	};
}

async function inbox({ db, workspace, core, user: self }: WorkspaceScope) {
	const viewer = workspace.memberId;
	const [mine, others] = await Promise.all([
		readPresence(core, self.id),
		workspacePeople(core, workspace),
	]);
	const people = [
		{
			memberId: null,
			name: self.name,
			status: mine.status,
			agent: undefined,
			...avatarFor(viewer, self.image),
		},
		...others.filter(({ agent }) => !agent || agent.owner.memberId === viewer),
	];
	const keys = people.map((person) => conversationKey(viewer, person.memberId));
	// One indexed lookup per current contact, with a single SQL parameter
	// regardless of workspace size. Never load full histories for the list.
	const rows = await db
		.select({
			conversation: directMessage.conversation,
			id: directMessage.id,
			sender: directMessage.senderId,
			preview: sql<string>`substr(${directMessage.body}, 1, 100)`,
			createdAt: directMessage.createdAt,
		})
		.from(directMessage)
		.where(sql`${directMessage.id} in (
			select (select id from direct_message where conversation = contacts.value
				order by id desc limit 1) from json_each(${JSON.stringify(keys)}) as contacts
		)`);
	const latest = new Map(rows.map((row) => [row.conversation, row]));
	return people.map(({ memberId, name, image, status, agent }) => {
		const last = latest.get(conversationKey(viewer, memberId));
		return {
			memberId,
			name,
			image,
			status,
			agent,
			latest: last
				? {
						id: last.id,
						mine: last.sender === viewer,
						preview: last.preview,
						createdAt: last.createdAt,
					}
				: null,
		};
	});
}

const pageSize = 50;

async function history(scope: WorkspaceScope, data: Inputs["history"]) {
	const { senderId, conversation } = await openConversation(scope, data);
	const { db } = scope;
	const rows = await db
		.select({
			id: directMessage.id,
			sender: directMessage.senderId,
			body: directMessage.body,
			createdAt: directMessage.createdAt,
		})
		.from(directMessage)
		.where(
			and(
				eq(directMessage.conversation, conversation),
				data.before ? lt(directMessage.id, data.before) : undefined,
			),
		)
		.orderBy(desc(directMessage.id))
		.limit(pageSize + 1);
	const messages = rows
		.slice(0, pageSize)
		.reverse()
		.map(({ sender, ...row }) => ({ ...row, mine: sender === senderId }));
	return {
		messages,
		before: rows.length > pageSize ? (messages[0]?.id ?? null) : null,
	};
}

async function send(scope: WorkspaceScope, data: Inputs["send"]) {
	const { senderId, recipientId, recipientRole, conversation } =
		await openConversation(scope, data);
	const { db } = scope;
	const { clientId, body } = data;
	const agents = recipientRole
		? await calledAgents(scope, { mentioned: [recipientId] })
		: [];
	const [sent] = db
		.insert(directMessage)
		.values({ id: newMessageId(), conversation, senderId, clientId, body })
		.onConflictDoNothing({
			target: [directMessage.senderId, directMessage.clientId],
		})
		.returning({ id: directMessage.id, createdAt: directMessage.createdAt })
		.all();
	if (!sent) {
		// A lost response may be retried, but never acknowledge different text
		// or a different recipient under the same send ID.
		const previous = await db
			.select({ id: directMessage.id })
			.from(directMessage)
			.where(
				and(
					eq(directMessage.senderId, senderId),
					eq(directMessage.clientId, clientId),
					eq(directMessage.conversation, conversation),
					eq(directMessage.body, body),
				),
			)
			.get();
		if (!previous)
			throw appError("MESSAGE_CONFLICT", 409, "Message already sent.");
		return previous.id;
	}
	scope.record({
		kind: "dm.created",
		message: {
			id: sent.id,
			body,
			createdAt: sent.createdAt.getTime(),
			senderId,
			recipientId,
		},
	});
	if (recipientRole)
		notify(
			scope,
			[{ memberId: recipientId, memberRole: recipientRole, kind: "dm" }],
			{
				channelId: null,
				postId: null,
				rootId: null,
				messageId: sent.id,
				body,
			},
		);
	callAgents(scope, agents, { messageId: sent.id });
	return sent.id;
}

export const dmOperations = { inbox, history, send };
