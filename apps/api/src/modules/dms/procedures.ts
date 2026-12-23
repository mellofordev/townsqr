import type { DirectTarget } from "@townsqr/contract/direct-messages";
import { and, desc, eq, lt, sql } from "drizzle-orm";
import type { RequestContext } from "#/core/context.ts";
import { appError } from "#/core/errors.ts";
import { newMessageId } from "#/core/ids.ts";
import { os } from "#/core/procedure.ts";
import { organizationMember } from "#/db/schema/core.ts";
import { directMessage } from "#/db/schema/workspace.ts";
import { avatarFor } from "#/modules/account/avatar-url.ts";
import { workspacePeople } from "#/modules/members/people.ts";
import { notify } from "#/modules/realtime/room-client.ts";
import { openWorkspace } from "#/modules/workspaces/membership.ts";

// The caller supplies only the other end. Even an owner cannot choose the
// viewer, and a new membership cannot inherit a former member's history.
function conversationKey(viewer: string, peer: string | null) {
	return JSON.stringify([viewer, peer ?? viewer].sort());
}

async function openConversation(ctx: RequestContext, data: DirectTarget) {
	const { core, db, workspace } = await openWorkspace(ctx, data.organizationId);
	const senderId = workspace.memberId;
	const recipientId = data.peerId ?? senderId;
	if (recipientId !== senderId) {
		const member = await core
			.select({ id: organizationMember.id })
			.from(organizationMember)
			.where(
				and(
					eq(organizationMember.id, recipientId),
					eq(organizationMember.organizationId, workspace.id),
				),
			)
			.get();
		if (!member) throw appError("MEMBER_NOT_FOUND", 404, "Member unavailable.");
	}
	return {
		db,
		workspace,
		senderId,
		recipientId,
		conversation: conversationKey(senderId, recipientId),
	};
}

const inbox = os.dms.inbox.handler(
	async ({ input: data, context: { ctx } }) => {
		const { db, workspace, core, user } = await openWorkspace(
			ctx,
			data.organizationId,
		);
		const viewer = workspace.memberId;
		const people = [
			{ memberId: null, name: user.name, ...avatarFor(viewer, user.image) },
			...(await workspacePeople(core, workspace)),
		];
		const keys = people.map((person) =>
			conversationKey(viewer, person.memberId),
		);
		// One indexed lookup per current contact, with a single D1 parameter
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
		return people.map(({ memberId, name, image }) => {
			const last = latest.get(conversationKey(viewer, memberId));
			return {
				memberId,
				name,
				image,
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
	},
);

const pageSize = 50;

const history = os.dms.history.handler(
	async ({ input: data, context: { ctx } }) => {
		const { db, senderId, conversation } = await openConversation(ctx, data);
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
	},
);

const send = os.dms.send.handler(async ({ input: data, context: { ctx } }) => {
	const { db, workspace, senderId, recipientId, conversation } =
		await openConversation(ctx, data);
	const { clientId, body } = data;
	const [sent] = await db
		.insert(directMessage)
		.values({ id: newMessageId(), conversation, senderId, clientId, body })
		.onConflictDoNothing({
			target: [directMessage.senderId, directMessage.clientId],
		})
		.returning({ id: directMessage.id });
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
	await notify(workspace, { type: "dm.changed", senderId, recipientId });
	return sent.id;
});

export const dms = { inbox, history, send };
