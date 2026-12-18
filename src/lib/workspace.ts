import { queryOptions } from "@tanstack/react-query";
import { createServerFn } from "@tanstack/react-start";
import { and, asc, eq, ne, notExists, sql } from "drizzle-orm";
import { z } from "zod";
import { getWorkspaceDb } from "#/db/index.ts";
import {
	channelMember,
	organizationChannel,
	post,
} from "#/db/schema/workspace.ts";
import { organization, organizationMember } from "#/db/schema.ts";
import { avatarFor } from "#/lib/avatar.ts";
import {
	channelId,
	channelTarget,
	newChannel,
	newWorkspace,
	workspaceId,
} from "#/lib/model.ts";
import { userKeys } from "#/lib/query-keys.ts";
import {
	assertCanManageWorkspace,
	canManageWorkspace,
	visibleChannel,
} from "#/server/authorization/workspace.ts";
import {
	createRequestContext,
	getWorkspaceContext,
	openWorkspace,
	requireSession,
	requireWorkspace,
	selectWorkspace,
} from "#/server/context.ts";
import { appError } from "#/server/errors.ts";
import { workspacePeople, workspaceRoster } from "#/server/people.ts";
import { removeFiles } from "#/server/post-media.ts";
import { provisionWorkspace } from "#/server/provision-workspace.ts";
import { notify } from "#/server/realtime.ts";

export const createWorkspace = createServerFn({ method: "POST" })
	.validator(newWorkspace)
	.handler(async ({ data }) => {
		const ctx = await createRequestContext();
		const existing = await getWorkspaceContext(ctx);
		const workspace = existing ?? (await provisionWorkspace(ctx, data));
		return { organizationId: workspace.id };
	});

export const switchWorkspace = createServerFn({ method: "POST" })
	.validator(z.object({ organizationId: workspaceId }))
	.handler(async ({ data }) => {
		const ctx = await createRequestContext();
		const workspace = await requireWorkspace(ctx, data.organizationId);
		await selectWorkspace(ctx.core, {
			userId: requireSession(ctx).user.id,
			organizationId: workspace.id,
		});
	});

export const renameWorkspace = createServerFn({ method: "POST" })
	.validator(newWorkspace.extend({ organizationId: workspaceId }))
	.handler(async ({ data }) => {
		const ctx = await createRequestContext();
		const workspace = await requireWorkspace(ctx, data.organizationId);
		assertCanManageWorkspace(workspace.memberRole);
		await ctx.core
			.update(organization)
			.set({ name: data.name, updatedAt: new Date() })
			.where(eq(organization.id, workspace.id));
		await notify(workspace, { type: "workspace.changed" });
	});

export const updateWorkspaceLogo = createServerFn({ method: "POST" })
	.validator(z.instanceof(FormData))
	.handler(async ({ data }) => {
		const { saveWorkspaceLogo } = await import("#/server/workspace-logo.ts");
		await saveWorkspaceLogo(data);
	});

function logoFor({ id, logoId }: { id: string; logoId: string | null }): {
	logo?: string;
} {
	return logoId
		? {
				logo: `/api/workspace-logo?workspace=${encodeURIComponent(id)}&v=${logoId}`,
			}
		: {};
}

export const getWorkspaceSummary = createServerFn({ method: "GET" }).handler(
	async () => {
		const ctx = await createRequestContext();
		const { user } = requireSession(ctx);
		const workspace = await getWorkspaceContext(ctx);
		if (!workspace) return null;
		const db = await getWorkspaceDb(ctx.env, workspace);
		const [channels, choices] = await Promise.all([
			db
				.select({
					id: organizationChannel.id,
					name: organizationChannel.name,
					slug: organizationChannel.slug,
					restricted: organizationChannel.restricted,
				})
				.from(organizationChannel)
				.where(visibleChannel(workspace))
				.orderBy(asc(organizationChannel.name)),
			ctx.core
				.select({
					id: organization.id,
					name: organization.name,
					logoId: organization.logoId,
				})
				.from(organizationMember)
				.innerJoin(
					organization,
					eq(organization.id, organizationMember.organizationId),
				)
				.where(
					and(
						eq(organizationMember.userId, user.id),
						eq(organization.state, "active"),
					),
				)
				.orderBy(asc(organization.name)),
		]);
		const manager = canManageWorkspace(workspace.memberRole);
		return {
			id: workspace.id,
			name: workspace.name,
			...logoFor(workspace),
			role: workspace.memberRole,
			canManageWorkspace: manager,
			inviteCode:
				manager && workspace.sharedInvitesEnabled ? workspace.inviteCode : null,
			user: {
				id: user.id,
				name: user.name,
				email: user.email,
				...avatarFor(workspace.memberId, user.image),
			},
			channels: channels.map((channel) => ({
				...channel,
				id: channelId.parse(channel.id),
			})),
			choices: choices.map((item) => ({
				id: workspaceId.parse(item.id),
				name: item.name,
				...logoFor(item),
			})),
		};
	},
);

export type Workspace = NonNullable<
	Awaited<ReturnType<typeof getWorkspaceSummary>>
>;
export type Channel = Workspace["channels"][number];
export type WorkspaceView = { workspace: Workspace; channel: Channel | null };

export function workspaceOptions(userId: string) {
	return queryOptions({
		queryKey: userKeys(userId).workspace,
		queryFn: () => getWorkspaceSummary(),
		staleTime: 15_000,
	});
}

export const getWorkspacePeople = createServerFn({ method: "GET" })
	.validator(z.object({ organizationId: workspaceId }))
	.handler(async ({ data }) => {
		const ctx = await createRequestContext();
		const workspace = await requireWorkspace(ctx, data.organizationId);
		return workspacePeople(ctx.core, workspace);
	});

export type WorkspacePerson = Awaited<
	ReturnType<typeof getWorkspacePeople>
>[number];

export const createChannel = createServerFn({ method: "POST" })
	.validator(newChannel)
	.handler(async ({ data }) => {
		const { workspace, db, user } = await openWorkspace(data.organizationId);
		assertCanManageWorkspace(workspace.memberRole);
		const [channel] = await db
			.insert(organizationChannel)
			.values({
				...data,
				id: crypto.randomUUID(),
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
	});

export const renameChannel = createServerFn({ method: "POST" })
	.validator(newChannel.and(channelTarget))
	.handler(async ({ data }) => {
		const { workspace, db } = await openWorkspace(data.organizationId);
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
	});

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
	.validator(
		channelTarget.extend({
			memberId: z.string().min(1).max(128),
			granted: z.boolean(),
		}),
	)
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
	.validator(
		z.union([
			channelTarget.extend({ restricted: z.boolean() }),
			channelTarget.extend({
				// null opens the channel. An empty list keeps it admin-only.
				memberIds: z.array(z.string().min(1).max(128)).nullable(),
			}),
		]),
	)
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

export const deleteChannel = createServerFn({ method: "POST" })
	.validator(channelTarget)
	.handler(async ({ data }) => {
		const { workspace, db } = await openWorkspace(data.organizationId);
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
		await notify(workspace, {
			type: "workspace.changed",
			resetChannel: data.channelId,
		});
	});
