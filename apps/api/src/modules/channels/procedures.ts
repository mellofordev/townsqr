import type { channelAccessInput } from "@townsqr/contract/access";
import { and, eq, ne, notExists, sql } from "drizzle-orm";
import type { z } from "zod";
import { getEnv } from "#/core/env.ts";
import { appError } from "#/core/errors.ts";
import { newChannelId } from "#/core/ids.ts";
import { os } from "#/core/procedure.ts";
import { organizationMember } from "#/db/schema/core.ts";
import {
	channelMember,
	organizationChannel,
	post,
} from "#/db/schema/workspace.ts";
import { workspaceRoster } from "#/modules/members/people.ts";
import { purgeVectors } from "#/modules/ontology/ingest.ts";
import { removeFiles } from "#/modules/posts/attachments.ts";
import { notify } from "#/modules/realtime/room-client.ts";
import {
	openWorkspace,
	type WorkspaceScope,
} from "#/modules/workspaces/membership.ts";
import {
	assertCanManageWorkspace,
	canManageWorkspace,
} from "#/modules/workspaces/permissions.ts";

const create = os.channels.create.handler(
	async ({ input: data, context: { ctx } }) => {
		const { workspace, db, user } = await openWorkspace(
			ctx,
			data.organizationId,
		);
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
		await notify(workspace, { type: "workspace.changed" });
		return channel;
	},
);

const rename = os.channels.rename.handler(
	async ({ input: data, context: { ctx } }) => {
		const { workspace, db } = await openWorkspace(ctx, data.organizationId);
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
		await notify(workspace, { type: "workspace.changed" });
		return updated;
	},
);

const remove = os.channels.remove.handler(
	async ({ input: data, context: { ctx } }) => {
		const { workspace, db } = await openWorkspace(ctx, data.organizationId);
		assertCanManageWorkspace(workspace.memberRole);
		// Channel foreign keys cascade through conversations and reactions.
		const [media, [deleted]] = await db.batch([
			db
				.select({ files: post.attachments })
				.from(post)
				.where(
					and(
						eq(post.channelId, data.channelId),
						sql`${post.attachments} <> '[]'`,
					),
				),
			db
				.delete(organizationChannel)
				.where(
					and(
						eq(organizationChannel.organizationId, workspace.id),
						eq(organizationChannel.id, data.channelId),
					),
				)
				.returning({ id: organizationChannel.id }),
		]);
		if (!deleted)
			throw appError("CHANNEL_NOT_FOUND", 404, "Channel not found.");
		await removeFiles(
			workspace.id,
			media.flatMap((item) => item.files),
		);
		await purgeVectors(getEnv(), db).catch((error) =>
			console.warn("Vector cleanup failed", error),
		);
		await notify(workspace, {
			type: "workspace.changed",
			resetChannel: data.channelId,
		});
	},
);

const access = os.channels.access.handler(
	async ({ input: data, context: { ctx } }) => {
		const { workspace, db, core } = await openWorkspace(
			ctx,
			data.organizationId,
		);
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
	},
);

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
const setMemberAccess = os.channels.setMemberAccess.handler(
	async ({ input: data, context: { ctx } }) => {
		const scope = await openWorkspace(ctx, data.organizationId);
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
		await notify(workspace, {
			type: "workspace.changed",
			resetChannel: data.channelId,
		});
	},
);

async function saveChannelAccess(
	db: WorkspaceScope["db"],
	data: z.infer<typeof channelAccessInput>,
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
		if (data.restricted) return await update;
		const clear = db
			.delete(channelMember)
			.where(eq(channelMember.channelId, data.channelId));
		return (await db.batch([clear, update]))[1];
	}

	// All statements in the D1 batch check visibility before the final
	// update changes it. A stale draft therefore writes nothing.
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
	const [, , updated] = await db.batch([remove, add, update]);
	return updated;
}

const updateAccess = os.channels.updateAccess.handler(
	async ({ input: data, context: { ctx } }) => {
		const scope = await openWorkspace(ctx, data.organizationId);
		assertCanManageWorkspace(scope.workspace.memberRole);
		if ("grant" in data)
			await assertEditableMembers(scope, [...data.grant, ...data.revoke]);
		const [updated] = await saveChannelAccess(scope.db, data);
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
		await notify(scope.workspace, {
			type: "workspace.changed",
			resetChannel: data.channelId,
		});
	},
);

export const channels = {
	create,
	rename,
	remove,
	access,
	setMemberAccess,
	updateAccess,
};
