import { createServerFn } from "@tanstack/react-start";
import { and, eq, sql } from "drizzle-orm";
import { channelMember, organizationChannel } from "#/db/schema/workspace.ts";
import { organizationMember } from "#/db/schema.ts";
import {
	assertCanManageWorkspace,
	canManageWorkspace,
} from "#/server/authorization/workspace.ts";
import { openWorkspace } from "#/server/context.ts";
import { appError } from "#/server/errors.ts";
import { workspaceRoster } from "#/server/people.ts";
import { notify } from "#/server/realtime.ts";
import { channelAccessInput, channelGrant } from "#/types/access.ts";
import { channelTarget } from "#/types/model.ts";

export const getChannelAccess = createServerFn({ method: "GET" })
	.validator(channelTarget)
	.handler(async ({ data }) => {
		const { workspace, db, core } = await openWorkspace(data.organizationId);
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
	});

// An individual toggle must never replace another member's grant, even when
// two managers are editing the same channel at the same time.
export const setChannelMemberAccess = createServerFn({ method: "POST" })
	.validator(channelGrant)
	.handler(async ({ data }) => {
		const { workspace, db, core } = await openWorkspace(data.organizationId);
		assertCanManageWorkspace(workspace.memberRole);
		const [member] = await core
			.select({ role: organizationMember.role })
			.from(organizationMember)
			.where(
				and(
					eq(organizationMember.organizationId, workspace.id),
					eq(organizationMember.id, data.memberId),
				),
			);
		if (!member || canManageWorkspace(member.role))
			throw appError(
				"WORKSPACE_FORBIDDEN",
				403,
				"Select a current workspace member.",
			);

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
	});

export const updateChannelAccess = createServerFn({ method: "POST" })
	.validator(channelAccessInput)
	.handler(async ({ data }) => {
		const { workspace, db, core } = await openWorkspace(data.organizationId);
		assertCanManageWorkspace(workspace.memberRole);
		const restricted =
			"restricted" in data ? data.restricted : data.memberIds !== null;
		const ids = [...new Set("memberIds" in data ? data.memberIds : [])];
		const json = JSON.stringify(ids);
		if (ids.length) {
			const members = await core
				.select({ role: organizationMember.role })
				.from(organizationMember)
				.where(
					and(
						eq(organizationMember.organizationId, workspace.id),
						sql`${organizationMember.id} in (select value from json_each(${json}))`,
					),
				);
			if (
				members.length !== ids.length ||
				members.some(({ role }) => canManageWorkspace(role))
			) {
				throw appError(
					"WORKSPACE_FORBIDDEN",
					403,
					"Select current workspace members.",
				);
			}
		}
		const update = db
			.update(organizationChannel)
			.set({ restricted, updatedAt: new Date() })
			.where(eq(organizationChannel.id, data.channelId))
			.returning({ id: organizationChannel.id });
		// Restricting from the dropdown must preserve grants another manager
		// may have just added. Opening the channel or submitting the full
		// editor replaces all grants atomically.
		const clearGrants = db
			.delete(channelMember)
			.where(eq(channelMember.channelId, data.channelId));
		const insertGrants = db.insert(channelMember).select(sql`
			select ${organizationChannel.id}, value from ${organizationChannel}, json_each(${json})
			where ${organizationChannel.id} = ${data.channelId}
		`);
		const [updated] =
			"restricted" in data && restricted
				? await update
				: (await db.batch([update, clearGrants, insertGrants]))[0];
		if (!updated)
			throw appError("CHANNEL_NOT_FOUND", 404, "Channel not found.");
		await notify(workspace, {
			type: "workspace.changed",
			resetChannel: data.channelId,
		});
	});
