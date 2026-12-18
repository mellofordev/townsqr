import { queryOptions } from "@tanstack/react-query";
import { createServerFn } from "@tanstack/react-start";
import { and, desc, eq, lt, sql } from "drizzle-orm";
import { z } from "zod";
import { directMessage } from "#/db/schema/workspace.ts";
import { organizationMember } from "#/db/schema.ts";
import { avatarFor } from "#/lib/avatar.ts";
import { maxBodyLength, workspaceId } from "#/lib/model.ts";
import { workspaceKeys } from "#/lib/query-keys.ts";
import type { Workspace } from "#/lib/workspace.ts";
import { openWorkspace } from "#/server/context.ts";
import { appError } from "#/server/errors.ts";
import { workspacePeople } from "#/server/people.ts";
import { notify } from "#/server/realtime.ts";

const target = z.object({
	organizationId: workspaceId,
	peerId: z.string().min(1).max(128).nullable(),
});

// The caller supplies only the other end. Even an owner cannot choose the
// viewer, and a new membership cannot inherit a former member's history.
function conversationKey(viewer: string, peer: string | null) {
	return JSON.stringify([viewer, peer ?? viewer].sort());
}

async function openConversation(data: z.infer<typeof target>) {
	const { core, db, workspace } = await openWorkspace(data.organizationId);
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

export const getDirectInbox = createServerFn({ method: "POST" })
	.validator(target.pick({ organizationId: true }))
	.handler(async ({ data }) => {
		const { db, workspace, core, user } = await openWorkspace(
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
	});

export type Contact = Awaited<ReturnType<typeof getDirectInbox>>[number];

const pageSize = 50;

export const getDirectMessages = createServerFn({ method: "POST" })
	.validator(target.extend({ before: z.int().positive().nullable() }))
	.handler(async ({ data }) => {
		const { db, senderId, conversation } = await openConversation(data);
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
			before: rows.length > pageSize ? messages[0]?.id : undefined,
		};
	});

export const sendDirectMessage = createServerFn({ method: "POST" })
	.validator(
		target.extend({
			body: z.string().trim().min(1).max(maxBodyLength),
			clientId: z.uuid(),
		}),
	)
	.handler(async ({ data }) => {
		const { db, workspace, senderId, recipientId, conversation } =
			await openConversation(data);
		const { clientId, body } = data;
		const [sent] = await db
			.insert(directMessage)
			.values({ conversation, senderId, clientId, body })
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

type History = Awaited<ReturnType<typeof getDirectMessages>>;

// Refresh just the latest page. Retain older messages when the pages overlap.
// After a long disconnect, restart at the latest page instead of showing a gap.
export function mergeHistory(loaded: History | undefined, latest: History) {
	if (!loaded || !latest.before) return latest;
	const overlap = loaded.messages.findIndex(
		(message) => message.id === latest.before,
	);
	if (overlap < 0) return latest;
	return {
		before: loaded.before,
		messages: [...loaded.messages.slice(0, overlap), ...latest.messages],
	};
}

export function directMessageOptions(
	workspace: Workspace,
	peerId: string | null,
) {
	const queryKey = [
		...workspaceKeys(workspace.user.id, workspace.id).dms,
		"conversation",
		peerId,
	] as const;
	return queryOptions({
		queryKey,
		queryFn: async ({ client }) => {
			const latest = await getDirectMessages({
				data: { organizationId: workspace.id, peerId, before: null },
			});
			return mergeHistory(client.getQueryData<History>(queryKey), latest);
		},
		gcTime: 0,
	});
}
