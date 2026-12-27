import type { ContractInputs } from "@townsqr/contract/contract";
import { and, eq, ne, notExists, sql } from "drizzle-orm";
import { appError } from "#/core/errors.ts";
import { newChannelId } from "#/core/ids.ts";
import { organizationMember } from "#/db/schema/core.ts";
import {
	channelMember,
	organizationChannel,
	post,
} from "#/db/schema/workspace.ts";
import type { WorkspaceScope } from "#/engine/scope.ts";
import { requireCustomEmoji } from "#/modules/emoji/operations.ts";
import { workspaceRoster } from "#/modules/members/people.ts";
import { purgeVectors } from "#/modules/ontology/ingest.ts";
import { removeFiles } from "#/modules/posts/attachments.ts";
import {
	assertCanManageWorkspace,
	canManageWorkspace,
} from "#/modules/workspaces/permissions.ts";

type Inputs = ContractInputs["channels"];

async function create(scope: WorkspaceScope, data: Inputs["create"]) {
	const { workspace, db, user } = scope;
	assertCanManageWorkspace(workspace.memberRole);
	const [channel] = await db
		.insert(organizationChannel)
		.values({
			...data,
			id: newChannelId(),
			createdByUserId: user.id,
		})
		.onConflictDoNothing()
		.returning({ slug: organizationChannel.slug });
	if (!channel)
		throw appError(
			"CHANNEL_ALREADY_EXISTS",
			409,
			"A channel with this name already exists.",
		);
	scope.record({ kind: "workspace.changed" });
	return channel;
}

async function rename(scope: WorkspaceScope, data: Inputs["rename"]) {
	const { workspace, db } = scope;
	assertCanManageWorkspace(workspace.memberRole);
	const duplicate = db
		.select({ id: organizationChannel.id })
		.from(organizationChannel)
		.where(
			and(
				eq(organizationChannel.slug, data.slug),
				ne(organizationChannel.id, data.channelId),
			),
		);
	const [updated] = await db
		.update(organizationChannel)
		.set({ name: data.name, slug: data.slug, updatedAt: new Date() })
		.where(
			and(eq(organizationChannel.id, data.channelId), notExists(duplicate)),
		)
		.returning({ slug: organizationChannel.slug });
	if (!updated)
		throw appError(
			"CHANNEL_ALREADY_EXISTS",
			409,
			"Channel unavailable or name already in use.",
		);
	scope.record({ kind: "workspace.changed" });
	return updated;
}

async function setIcon(scope: WorkspaceScope, data: Inputs["setIcon"]) {
	const { workspace, db } = scope;
	assertCanManageWorkspace(workspace.memberRole);
	if (data.icon?.kind === "custom") requireCustomEmoji(db, data.icon.id);
	const updated = db
		.update(organizationChannel)
		.set({ icon: data.icon, updatedAt: new Date() })
		.where(eq(organizationChannel.id, data.channelId))
		.returning({ id: organizationChannel.id })
		.get();
	if (!updated) throw appError("CHANNEL_NOT_FOUND", 404, "Channel not found.");
	scope.record({ kind: "workspace.changed" });
}

async function remove(scope: WorkspaceScope, data: Inputs["remove"]) {
	const { workspace, db } = scope;
	assertCanManageWorkspace(workspace.memberRole);
	// Channel foreign keys cascade through conversations and reactions.
	const [media, deleted] = db.transaction(
		() =>
			[
				db
					.select({ files: post.attachments })
					.from(post)
					.where(
						and(
							eq(post.channelId, data.channelId),
							sql`${post.attachments} <> '[]'`,
						),
					)
					.all(),
				db
					.delete(organizationChannel)
					.where(eq(organizationChannel.id, data.channelId))
					.returning({ id: organizationChannel.id })
					.get(),
			] as const,
	);
	if (!deleted) throw appError("CHANNEL_NOT_FOUND", 404, "Channel not found.");
	await removeFiles(
		workspace.id,
		media.flatMap((item) => item.files),
	);
	await purgeVectors(scope.env, db).catch((error) =>
		console.warn("Vector cleanup failed", error),
	);
	scope.record({ kind: "workspace.changed", channelId: data.channelId });
}

async function access(scope: WorkspaceScope, data: Inputs["access"]) {
	const { workspace, db, core } = scope;
	assertCanManageWorkspace(workspace.memberRole);
	const [grants, members] = await Promise.all([
		db
			.select({
				restricted: organizationChannel.restricted,
				memberId: channelMember.memberId,
			})
			.from(organizationChannel)
			.leftJoin(
				channelMember,
				eq(channelMember.channelId, organizationChannel.id),
			)
			.where(eq(organizationChannel.id, data.channelId)),
		workspaceRoster(core, workspace),
	]);
	if (!grants[0])
		throw appError("CHANNEL_NOT_FOUND", 404, "Channel not found.");
	const granted = new Set(grants.map((grant) => grant.memberId));
	return {
		restricted: grants[0].restricted,
		members: members.map((member) => ({
			...member,
			automatic: canManageWorkspace(member.role),
			selected: granted.has(member.id),
		})),
	};
}

async function assertEditableMembers(
	{ core, workspace }: WorkspaceScope,
	ids: string[],
) {
	const unique = [...new Set(ids)];
	if (!unique.length) return;
	const members = await core
		.select({ role: organizationMember.role })
		.from(organizationMember)
		.where(
			and(
				eq(organizationMember.organizationId, workspace.id),
				sql`${organizationMember.id} in (select value from json_each(${JSON.stringify(unique)}))`,
			),
		);
	if (
		members.length !== unique.length ||
		members.some(({ role }) => canManageWorkspace(role))
	) {
		throw appError(
			"WORKSPACE_FORBIDDEN",
			403,
			"Select current workspace members.",
		);
	}
}

// An individual toggle must never replace another member's grant, even when
// two managers are editing the same channel at the same time.
async function setMemberAccess(
	scope: WorkspaceScope,
	data: Inputs["setMemberAccess"],
) {
	const { workspace, db } = scope;
	assertCanManageWorkspace(workspace.memberRole);
	await assertEditableMembers(scope, [data.memberId]);

	const restricted = and(
		eq(organizationChannel.id, data.channelId),
		eq(organizationChannel.restricted, true),
	);
	const [changed] = data.granted
		? await db
				.insert(channelMember)
				.select(sql`
				select ${organizationChannel.id}, ${data.memberId} from ${organizationChannel}
				where ${restricted}
			`)
				.onConflictDoNothing()
				.returning({ id: channelMember.memberId })
		: await db
				.delete(channelMember)
				.where(
					and(
						eq(channelMember.memberId, data.memberId),
						eq(
							channelMember.channelId,
							db
								.select({ id: organizationChannel.id })
								.from(organizationChannel)
								.where(restricted),
						),
					),
				)
				.returning({ id: channelMember.memberId });
	if (!changed)
		throw appError(
			"CHANNEL_ACCESS_CONFLICT",
			409,
			"Channel access has already changed.",
		);
	scope.record({ kind: "workspace.changed", channelId: data.channelId });
}

function saveChannelAccess(
	db: WorkspaceScope["db"],
	data: Inputs["updateAccess"],
) {
	const channel = eq(organizationChannel.id, data.channelId);
	const target =
		"wasRestricted" in data
			? and(channel, eq(organizationChannel.restricted, data.wasRestricted))
			: channel;
	const update = db
		.update(organizationChannel)
		.set({
			restricted: "restricted" in data ? data.restricted : true,
			updatedAt: new Date(),
		})
		.where(target)
		.returning({ id: organizationChannel.id });

	if ("restricted" in data) {
		// Only an explicit switch to Everyone clears all grants.
		if (data.restricted) return update.all();
		return db.transaction(() => {
			db.delete(channelMember)
				.where(eq(channelMember.channelId, data.channelId))
				.run();
			return update.all();
		});
	}

	// Every statement checks visibility before the final update changes it.
	// A stale draft therefore writes nothing.
	const matchingChannel = db
		.select({ id: organizationChannel.id })
		.from(organizationChannel)
		.where(target);
	const remove = db
		.delete(channelMember)
		.where(
			and(
				eq(channelMember.channelId, matchingChannel),
				sql`${channelMember.memberId} in (select value from json_each(${JSON.stringify(data.revoke)}))`,
			),
		);
	const add = db
		.insert(channelMember)
		.select(sql`
		select ${organizationChannel.id}, value from ${organizationChannel}, json_each(${JSON.stringify(data.grant)})
		where ${target}
	`)
		.onConflictDoNothing();
	return db.transaction(() => {
		remove.run();
		add.run();
		return update.all();
	});
}

async function updateAccess(
	scope: WorkspaceScope,
	data: Inputs["updateAccess"],
) {
	assertCanManageWorkspace(scope.workspace.memberRole);
	if ("grant" in data)
		await assertEditableMembers(scope, [...data.grant, ...data.revoke]);
	const [updated] = saveChannelAccess(scope.db, data);
	if (!updated) {
		const existing = await scope.db
			.select({ id: organizationChannel.id })
			.from(organizationChannel)
			.where(eq(organizationChannel.id, data.channelId))
			.get();
		if (!existing)
			throw appError("CHANNEL_NOT_FOUND", 404, "Channel not found.");
		throw appError(
			"CHANNEL_ACCESS_CONFLICT",
			409,
			"Channel visibility changed. Review access and try again.",
		);
	}
	scope.record({ kind: "workspace.changed", channelId: data.channelId });
}

export const channelOperations = {
	create,
	rename,
	setIcon,
	remove,
	access,
	setMemberAccess,
	updateAccess,
};
