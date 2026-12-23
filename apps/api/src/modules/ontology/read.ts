import type { Attachment } from "@townsqr/contract/attachments";
import type { ChannelId } from "@townsqr/contract/model";
import type {
	NodeId,
	OntologyNode,
	Person,
	PersonId,
} from "@townsqr/contract/ontology";
import { and, eq, inArray, sql } from "drizzle-orm";
import { organizationMember, user } from "#/db/schema/core.ts";
import {
	entity,
	node,
	nodeMention,
	organizationChannel,
	post,
} from "#/db/schema/workspace.ts";
import { avatarFor } from "#/modules/account/avatar-url.ts";
import type { WorkspaceScope } from "#/modules/workspaces/membership.ts";
import {
	type Membership,
	visibleChannel,
} from "#/modules/workspaces/permissions.ts";

export function readableNode(workspace: Membership) {
	const allowed = visibleChannel(workspace);
	if (!allowed) return undefined;
	return inArray(
		node.channelId,
		sql`(select ${organizationChannel.id} from ${organizationChannel} where ${allowed})`,
	);
}

export async function readableChannelIds(scope: WorkspaceScope) {
	const allowed = visibleChannel(scope.workspace);
	if (!allowed) return undefined;
	const rows = await scope.db
		.select({ id: organizationChannel.id })
		.from(organizationChannel)
		.where(allowed);
	return rows.map((row) => row.id as string);
}

export async function permitted(
	scope: WorkspaceScope,
	ids: readonly NodeId[],
	extra?: ReturnType<typeof and>,
) {
	if (!ids.length) return new Set<NodeId>();
	const rows = await scope.db
		.select({ id: node.id })
		.from(node)
		.where(
			and(
				sql`${node.id} in (select value from json_each(${JSON.stringify(ids)}))`,
				readableNode(scope.workspace),
				extra,
			),
		);
	return new Set(rows.map((row) => row.id));
}

export async function personProfiles(
	scope: WorkspaceScope,
	people: readonly { id: string; refId: string }[],
) {
	const refs = [...new Set(people.map((p) => p.refId))];
	const rows = refs.length
		? await scope.core
				.select({
					userId: user.id,
					name: user.name,
					image: user.image,
					memberId: organizationMember.id,
				})
				.from(organizationMember)
				.innerJoin(user, eq(organizationMember.userId, user.id))
				.where(
					and(
						eq(organizationMember.organizationId, scope.workspace.id),
						sql`${user.id} in (select value from json_each(${JSON.stringify(refs)}))`,
					),
				)
		: [];
	const byUser = new Map(rows.map((row) => [row.userId, row]));
	return new Map<string, Person>(
		people.map(({ id, refId }) => {
			const profile = byUser.get(refId);
			return [
				id,
				profile
					? {
							id: id as PersonId,
							memberId: profile.memberId,
							name: profile.name,
							...avatarFor(profile.memberId, profile.image),
						}
					: { id: id as PersonId, memberId: null, name: "Former member" },
			];
		}),
	);
}

// Callers must pass IDs that already passed `permitted` or `readableNode`.
export async function hydrate(
	scope: WorkspaceScope,
	ids: readonly NodeId[],
): Promise<OntologyNode[]> {
	if (!ids.length) return [];
	const { db } = scope;
	const list = JSON.stringify(ids);
	const [rows, mentions] = await Promise.all([
		db
			.select({
				id: node.id,
				kind: node.kind,
				text: node.text,
				status: node.status,
				createdAt: node.createdAt,
				postId: node.postId,
				threadId: node.threadId,
				attachments: post.attachments,
				channel: {
					id: organizationChannel.id,
					name: organizationChannel.name,
					slug: organizationChannel.slug,
				},
				authorId: entity.id,
				authorRef: entity.refId,
			})
			.from(node)
			.innerJoin(post, eq(post.id, node.postId))
			.innerJoin(
				organizationChannel,
				eq(organizationChannel.id, node.channelId),
			)
			.innerJoin(entity, eq(entity.id, node.authorId))
			.where(sql`${node.id} in (select value from json_each(${list}))`),
		db
			.select({
				nodeId: nodeMention.nodeId,
				id: entity.id,
				refId: entity.refId,
			})
			.from(nodeMention)
			.innerJoin(entity, eq(entity.id, nodeMention.personId))
			.where(
				sql`${nodeMention.nodeId} in (select value from json_each(${list}))`,
			),
	]);
	const profiles = await personProfiles(scope, [
		...rows.map((row) => ({ id: row.authorId, refId: row.authorRef })),
		...mentions,
	]);
	const byId = new Map(
		rows.map(({ attachments, authorId, authorRef, channel, ...row }) => {
			const author = profiles.get(authorId);
			const attachment: Attachment | null =
				row.kind === "artifact"
					? (attachments.find((file) => file.id === row.id) ?? null)
					: null;
			return [
				row.id,
				{
					...row,
					channel: { ...channel, id: channel.id as ChannelId },
					attachment,
					author: author ?? {
						id: authorId as PersonId,
						memberId: null,
						name: "Former member",
					},
					mentions: mentions.flatMap((mention) => {
						const person = profiles.get(mention.id);
						return mention.nodeId === row.id && person ? [person] : [];
					}),
				} satisfies OntologyNode,
			];
		}),
	);
	return ids.flatMap((id) => {
		const item = byId.get(id);
		return item ? [item] : [];
	});
}

export async function personFor(scope: WorkspaceScope) {
	const row = await scope.db
		.select({ id: entity.id })
		.from(entity)
		.where(and(eq(entity.type, "person"), eq(entity.refId, scope.user.id)))
		.get();
	return row?.id;
}
