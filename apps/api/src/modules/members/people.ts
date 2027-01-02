import type { ChannelId } from "@townsqr/contract/model";
import { type Mention, maxMentions } from "@townsqr/contract/posts";
import { and, asc, eq, inArray, ne, or, sql } from "drizzle-orm";
import { appError } from "#/core/errors.ts";
import type { CoreDatabase } from "#/db/client.ts";
import { organizationMember, user, userPresence } from "#/db/schema/core.ts";
import { channelMember, organizationChannel } from "#/db/schema/workspace.ts";
import type { WorkspaceScope } from "#/engine/scope.ts";
import { avatarFor } from "#/modules/account/avatar-url.ts";
import { presenceFields, statusFrom } from "#/modules/account/presence.ts";
import { agentFrom, owner, ownerMember } from "#/modules/agents/profile.ts";
import type { WorkspaceContext } from "#/modules/workspaces/membership.ts";
import {
	assertCanManageWorkspace,
	visibleChannel,
} from "#/modules/workspaces/permissions.ts";

// Only the server uses account IDs. Views receive workspace-scoped member
// IDs and avatar URLs. Use one SQL parameter even for long conversations.
export async function authorProfiles(
	{ workspace, core, user: current }: WorkspaceScope,
	posts: readonly { authorId: string }[],
) {
	const ids = [...new Set(posts.map(({ authorId }) => authorId))].filter(
		(id) => id && id !== current.id,
	);
	const authors = ids.length
		? await core
				.select({
					id: user.id,
					name: user.name,
					image: user.image,
					agent: user.agentKind,
					memberId: organizationMember.id,
				})
				.from(organizationMember)
				.innerJoin(user, eq(organizationMember.userId, user.id))
				.where(
					and(
						eq(organizationMember.organizationId, workspace.id),
						sql`${user.id} in (select value from json_each(${JSON.stringify(ids)}))`,
					),
				)
		: [];
	authors.push({
		id: current.id,
		name: current.name,
		image: current.image ?? null,
		agent: null,
		memberId: workspace.memberId,
	});
	return new Map(
		authors.map(({ id, name, image, agent, memberId }) => [
			id,
			{
				memberId,
				name,
				agent: agent ?? undefined,
				...avatarFor(memberId, image),
			},
		]),
	);
}

type PeopleFilter =
	| { term: string }
	| { mentions: Mention[] }
	| { body: string };

function wanted(filter: PeopleFilter) {
	if ("mentions" in filter)
		return inArray(
			organizationMember.id,
			filter.mentions.map((m) => m.memberId),
		);
	if ("body" in filter)
		return sql`instr(${filter.body}, '@' || ${user.name}) > 0`;
	return sql`instr(lower(${user.name}),lower(${filter.term})) > 0`;
}

// Suggestions and saved tags use membership IDs, and never expose emails or
// account IDs. The destination determines which members may be selected.
export async function channelPeople(
	{ workspace, core, db }: WorkspaceScope,
	channelId: ChannelId,
	filter: PeopleFilter,
) {
	const channel = await db
		.select({ restricted: organizationChannel.restricted })
		.from(organizationChannel)
		.where(
			and(eq(organizationChannel.id, channelId), visibleChannel(workspace)),
		)
		.get();
	if (!channel) throw appError("CHANNEL_NOT_FOUND", 404, "Channel not found.");
	const granted = channel.restricted
		? await db
				.select({ id: channelMember.memberId })
				.from(channelMember)
				.where(eq(channelMember.channelId, channelId))
		: null;
	const people = await core
		.select({
			memberId: organizationMember.id,
			name: user.name,
			image: user.image,
			agent: user.agentKind,
		})
		.from(organizationMember)
		.innerJoin(user, eq(organizationMember.userId, user.id))
		.where(
			and(
				eq(organizationMember.organizationId, workspace.id),
				granted
					? or(
							inArray(organizationMember.role, ["owner", "admin"]),
							sql`${organizationMember.id} in (select value from json_each(${JSON.stringify(granted.map((m) => m.id))}))`,
						)
					: undefined,
				wanted(filter),
			),
		)
		.orderBy(asc(user.name), asc(organizationMember.id))
		.limit("term" in filter ? 8 : maxMentions);
	return people.map(({ memberId, name, image, agent }) => ({
		memberId,
		name,
		...("term" in filter
			? { agent: agent ?? undefined, ...avatarFor(memberId, image) }
			: {}),
	}));
}

export async function workspacePeople(
	core: CoreDatabase,
	workspace: WorkspaceContext,
) {
	const people = await core
		.select({
			memberId: organizationMember.id,
			name: user.name,
			image: user.image,
			role: organizationMember.role,
			agentKind: user.agentKind,
			ownerId: ownerMember.id,
			ownerName: owner.name,
			...presenceFields,
		})
		.from(organizationMember)
		.innerJoin(user, eq(user.id, organizationMember.userId))
		.leftJoin(ownerMember, eq(ownerMember.id, user.agentOwnerId))
		.leftJoin(owner, eq(owner.id, ownerMember.userId))
		.leftJoin(userPresence, eq(userPresence.userId, user.id))
		.where(
			and(
				eq(organizationMember.organizationId, workspace.id),
				ne(organizationMember.id, workspace.memberId),
			),
		)
		.orderBy(sql`lower(${user.name})`, asc(organizationMember.id));
	return people.map((row) => ({
		memberId: row.memberId,
		name: row.name,
		role: row.role,
		status: statusFrom(row),
		agent: agentFrom(row),
		...avatarFor(row.memberId, row.image),
	}));
}

// Only the manager-facing settings screens may request members' emails.
export async function workspaceRoster(
	core: CoreDatabase,
	workspace: WorkspaceContext,
) {
	assertCanManageWorkspace(workspace.memberRole);
	const members = await core
		.select({
			id: organizationMember.id,
			name: user.name,
			email: user.email,
			image: user.image,
			role: organizationMember.role,
			agentKind: user.agentKind,
			ownerId: ownerMember.id,
			ownerName: owner.name,
		})
		.from(organizationMember)
		.innerJoin(user, eq(user.id, organizationMember.userId))
		.leftJoin(ownerMember, eq(ownerMember.id, user.agentOwnerId))
		.leftJoin(owner, eq(owner.id, ownerMember.userId))
		.where(eq(organizationMember.organizationId, workspace.id))
		.orderBy(asc(user.name), asc(user.email));
	return members.map(({ id, name, email, image, role, ...row }) => {
		const agent = agentFrom(row);
		return {
			id,
			name,
			role,
			agent,
			email: agent ? null : email,
			...avatarFor(id, image),
		};
	});
}
