import { queryOptions, useSuspenseQuery } from "@tanstack/react-query";
import { createServerFn } from "@tanstack/react-start";
import { and, asc, count, eq, inArray, sql } from "drizzle-orm";

import { chunks, getWorkspaceDb } from "#/db/index.ts";
import {
	organizationChannel,
	organizationInvite,
	organizationInviteChannel,
} from "#/db/schema/workspace.ts";
import { organizationMember, user } from "#/db/schema.ts";
import { useAuthSession } from "#/lib/auth-session.ts";
import { useOnboardingStatus } from "#/lib/onboarding.ts";
import {
	assertCanManageWorkspace,
	canManageWorkspace,
} from "#/server/authorization/workspace.ts";
import {
	createRequestContext,
	getWorkspaceContext,
	requireSession,
	requireWorkspace,
} from "#/server/context.ts";
import { appError } from "#/server/errors.ts";
import {
	validateCreateOrganizationChannel,
	validateCreateOrganizationInvite,
	validateUpdateOrganizationChannel,
	validateUpdateOrganizationMemberRole,
	validateWorkspaceId,
} from "#/server/validators/workspace.ts";
import type { WorkspaceSettings, WorkspaceSummary } from "#/types/index.ts";

export const workspaceSummaryQueryKey = ["workspace", "summary"] as const;
export const workspaceSettingsQueryKey = ["workspace", "settings"] as const;

async function getCurrentWorkspace(organizationId: string) {
	const ctx = await createRequestContext();
	const session = requireSession(ctx);
	const workspace = await requireWorkspace(ctx, organizationId);

	return {
		env: ctx.env,
		core: ctx.core,
		request: ctx.request,
		session,
		workspace,
	};
}

export const getWorkspaceSummary = createServerFn({ method: "GET" })
	.validator(validateWorkspaceId)
	.handler(async ({ data }): Promise<WorkspaceSummary | null> => {
		const ctx = await createRequestContext();

		if (!ctx.session) {
			return null;
		}

		const workspace = await getWorkspaceContext(ctx, data);

		if (!workspace) {
			return null;
		}

		const canManage = canManageWorkspace(workspace.memberRole);
		const db = await getWorkspaceDb(ctx.env, workspace);
		const [channels, members, inviteCountRows] = await Promise.all([
			db
				.select({
					createdAt: organizationChannel.createdAt,
					id: organizationChannel.id,
					name: organizationChannel.name,
					slug: organizationChannel.slug,
				})
				.from(organizationChannel)
				.where(eq(organizationChannel.organizationId, workspace.id))
				.orderBy(
					asc(organizationChannel.createdAt),
					asc(organizationChannel.name),
				),
			ctx.core
				.select({
					id: user.id,
					imageUrl: user.image,
					name: user.name,
				})
				.from(organizationMember)
				.innerJoin(user, eq(organizationMember.userId, user.id))
				.where(eq(organizationMember.organizationId, workspace.id))
				.orderBy(asc(user.name)),
			db
				.select({ value: count() })
				.from(organizationInvite)
				.where(
					and(
						eq(organizationInvite.organizationId, workspace.id),
						eq(organizationInvite.status, "pending"),
					),
				),
		]);

		return {
			organization: {
				id: workspace.id,
				inviteCode: canManage ? workspace.inviteCode : "",
				name: workspace.name,
				type: workspace.type,
			},
			channels: channels.map((channel) => ({
				...channel,
				createdAt: channel.createdAt.toISOString(),
			})),
			members,
			counts: {
				channels: channels.length,
				members: members.length,
				pendingInvites: Number(inviteCountRows[0]?.value ?? 0),
			},
			member: {
				role: workspace.memberRole,
			},
		};
	});

export const getWorkspaceSettings = createServerFn({ method: "GET" })
	.validator(validateWorkspaceId)
	.handler(async ({ data }): Promise<WorkspaceSettings | null> => {
		const ctx = await createRequestContext();

		if (!ctx.session) {
			return null;
		}

		const workspace = await getWorkspaceContext(ctx, data);

		if (!workspace) {
			return null;
		}

		const canManage = canManageWorkspace(workspace.memberRole);
		const db = await getWorkspaceDb(ctx.env, workspace);
		const [channels, members, invites, inviteChannels] = await Promise.all([
			db
				.select({
					createdAt: organizationChannel.createdAt,
					id: organizationChannel.id,
					name: organizationChannel.name,
					slug: organizationChannel.slug,
				})
				.from(organizationChannel)
				.where(eq(organizationChannel.organizationId, workspace.id))
				.orderBy(
					asc(organizationChannel.createdAt),
					asc(organizationChannel.name),
				),
			ctx.core
				.select({
					id: organizationMember.id,
					joinedAt: organizationMember.createdAt,
					role: organizationMember.role,
					userEmail: user.email,
					userId: user.id,
					userImage: user.image,
					userName: user.name,
				})
				.from(organizationMember)
				.innerJoin(user, eq(organizationMember.userId, user.id))
				.where(eq(organizationMember.organizationId, workspace.id))
				.orderBy(asc(organizationMember.createdAt), asc(user.name)),
			canManage
				? db
						.select()
						.from(organizationInvite)
						.where(eq(organizationInvite.organizationId, workspace.id))
						.orderBy(asc(organizationInvite.createdAt))
				: [],
			canManage
				? db
						.select({
							channelId: organizationInviteChannel.channelId,
							inviteId: organizationInviteChannel.inviteId,
						})
						.from(organizationInviteChannel)
						.innerJoin(
							organizationInvite,
							eq(organizationInvite.id, organizationInviteChannel.inviteId),
						)
						.where(eq(organizationInvite.organizationId, workspace.id))
				: [],
		]);
		const channelIdsByInviteId = new Map<string, string[]>();

		for (const inviteChannel of inviteChannels) {
			const channelIds = channelIdsByInviteId.get(inviteChannel.inviteId) ?? [];

			channelIds.push(inviteChannel.channelId);
			channelIdsByInviteId.set(inviteChannel.inviteId, channelIds);
		}

		return {
			organization: {
				id: workspace.id,
				inviteCode: canManage ? workspace.inviteCode : "",
				name: workspace.name,
				type: workspace.type,
			},
			channels: channels.map((channel) => ({
				...channel,
				createdAt: channel.createdAt.toISOString(),
			})),
			members: members.map((member) => ({
				id: member.id,
				joinedAt: member.joinedAt.toISOString(),
				role: member.role,
				user: {
					email: member.userEmail,
					id: member.userId,
					imageUrl: member.userImage,
					name: member.userName,
				},
			})),
			invites: invites.map((invite) => ({
				...invite,
				channelIds: channelIdsByInviteId.get(invite.id) ?? [],
				createdAt: invite.createdAt.toISOString(),
				inviteCode: canManage ? invite.inviteCode : "",
			})),
			member: {
				role: workspace.memberRole,
				userId: ctx.session.user.id,
			},
		};
	});

export const createOrganizationInvite = createServerFn({ method: "POST" })
	.validator(validateCreateOrganizationInvite)
	.handler(async ({ data }) => {
		const { env, session, workspace, request } = await getCurrentWorkspace(
			data.organizationId,
		);

		assertCanManageWorkspace(workspace.memberRole);
		const db = await getWorkspaceDb(env, workspace);

		const { email, role, channelIds } = data;
		if (role === "owner" && workspace.memberRole !== "owner") {
			throw appError(
				"WORKSPACE_FORBIDDEN",
				403,
				"Only owners can invite owners.",
			);
		}
		for (const group of chunks(channelIds, 99)) {
			const channels = await db
				.select({ id: organizationChannel.id })
				.from(organizationChannel)
				.where(
					and(
						eq(organizationChannel.organizationId, workspace.id),
						inArray(organizationChannel.id, group),
					),
				);
			if (channels.length !== group.length) {
				throw appError(
					"CHANNEL_NOT_FOUND",
					404,
					"One or more selected channels no longer exist.",
				);
			}
		}
		const inviteId = crypto.randomUUID();
		// A replacement and its selected channels must succeed or fail together.
		await db.batch([
			db
				.delete(organizationInvite)
				.where(
					and(
						eq(organizationInvite.organizationId, workspace.id),
						eq(organizationInvite.email, email),
						eq(organizationInvite.status, "pending"),
					),
				),
			db.insert(organizationInvite).values({
				id: inviteId,
				organizationId: workspace.id,
				email,
				inviteCode: workspace.inviteCode,
				invitedByUserId: session.user.id,
				role,
			}),
			...chunks(channelIds).map((group) =>
				db.insert(organizationInviteChannel).values(
					group.map((channelId) => ({
						id: crypto.randomUUID(),
						inviteId,
						channelId,
					})),
				),
			),
		]);

		const { sendWorkspaceInvites } = await import("#/lib/email.ts");
		await sendWorkspaceInvites({
			workspace,
			request,
			invitedByName: session.user.name,
			emails: [email],
		});

		return { id: inviteId };
	});

export const createOrganizationChannel = createServerFn({ method: "POST" })
	.validator(validateCreateOrganizationChannel)
	.handler(async ({ data }) => {
		const { env, session, workspace } = await getCurrentWorkspace(
			data.organizationId,
		);

		assertCanManageWorkspace(workspace.memberRole);
		const db = await getWorkspaceDb(env, workspace);

		const { name, slug } = data;
		const [existingChannel] = await db
			.select({ id: organizationChannel.id })
			.from(organizationChannel)
			.where(
				and(
					eq(organizationChannel.organizationId, workspace.id),
					eq(organizationChannel.slug, slug),
				),
			)
			.limit(1);

		if (existingChannel) {
			throw appError(
				"CHANNEL_ALREADY_EXISTS",
				409,
				"A channel with this name already exists.",
			);
		}

		const [channel] = await db
			.insert(organizationChannel)
			.values({
				id: crypto.randomUUID(),
				organizationId: workspace.id,
				name,
				slug,
				createdByUserId: session.user.id,
			})
			.returning({ id: organizationChannel.id });

		return { id: channel?.id };
	});

export const updateOrganizationChannel = createServerFn({ method: "POST" })
	.validator(validateUpdateOrganizationChannel)
	.handler(async ({ data }) => {
		const { env, workspace } = await getCurrentWorkspace(data.organizationId);

		assertCanManageWorkspace(workspace.memberRole);
		const db = await getWorkspaceDb(env, workspace);

		const { name, slug } = data;
		const [channel] = await db
			.select({
				id: organizationChannel.id,
				slug: organizationChannel.slug,
			})
			.from(organizationChannel)
			.where(
				and(
					eq(organizationChannel.id, data.channelId),
					eq(organizationChannel.organizationId, workspace.id),
				),
			)
			.limit(1);

		if (!channel) {
			throw appError("CHANNEL_NOT_FOUND", 404, "Channel was not found.");
		}

		if (channel.slug !== slug) {
			const [existingChannel] = await db
				.select({ id: organizationChannel.id })
				.from(organizationChannel)
				.where(
					and(
						eq(organizationChannel.organizationId, workspace.id),
						eq(organizationChannel.slug, slug),
					),
				)
				.limit(1);

			if (existingChannel) {
				throw appError(
					"CHANNEL_ALREADY_EXISTS",
					409,
					"A channel with this name already exists.",
				);
			}
		}

		await db
			.update(organizationChannel)
			.set({
				name,
				slug,
				updatedAt: new Date(),
			})
			.where(
				and(
					eq(organizationChannel.id, channel.id),
					eq(organizationChannel.organizationId, workspace.id),
				),
			);

		return { id: channel.id };
	});

export const updateOrganizationMemberRole = createServerFn({ method: "POST" })
	.validator(validateUpdateOrganizationMemberRole)
	.handler(async ({ data }) => {
		const {
			core: db,
			session,
			workspace,
		} = await getCurrentWorkspace(data.organizationId);
		assertCanManageWorkspace(workspace.memberRole);
		const { role } = data;
		const [targetMember] = await db
			.select({
				id: organizationMember.id,
				role: organizationMember.role,
				userId: organizationMember.userId,
			})
			.from(organizationMember)
			.where(
				and(
					eq(organizationMember.id, data.memberId),
					eq(organizationMember.organizationId, workspace.id),
				),
			)
			.limit(1);

		if (!targetMember) {
			throw appError("MEMBER_NOT_FOUND", 404, "Member was not found.");
		}

		if (targetMember.userId === session.user.id) {
			throw appError("MEMBER_INVALID", 400, "You cannot change your own role.");
		}

		if (
			workspace.memberRole !== "owner" &&
			(targetMember.role === "owner" || role === "owner")
		) {
			throw appError(
				"WORKSPACE_FORBIDDEN",
				403,
				"Only owners can change owner roles.",
			);
		}

		const [updated] = await db
			.update(organizationMember)
			.set({ role })
			.where(
				and(
					eq(organizationMember.id, targetMember.id),
					eq(organizationMember.organizationId, workspace.id),
					eq(organizationMember.role, targetMember.role),
					targetMember.role === "owner" && role !== "owner"
						? sql`(SELECT count(*) FROM organization_member WHERE organization_id = ${workspace.id} AND role = 'owner') > 1`
						: undefined,
				),
			)
			.returning({ id: organizationMember.id });
		if (!updated)
			throw appError(
				"MEMBER_INVALID",
				409,
				"Member changed or this is the last workspace owner.",
			);
		return updated;
	});

interface Scope {
	organizationId: string;
	userId: string;
}

export function workspaceSummaryQueryOptions(scope: Scope) {
	return queryOptions({
		queryKey: [...workspaceSummaryQueryKey, scope],
		queryFn: () => getWorkspaceSummary({ data: scope.organizationId }),
		staleTime: 15 * 1000,
	});
}

export function workspaceSettingsQueryOptions(scope: Scope) {
	return queryOptions({
		queryKey: [...workspaceSettingsQueryKey, scope],
		queryFn: () => getWorkspaceSettings({ data: scope.organizationId }),
		staleTime: 15 * 1000,
	});
}

function useScope() {
	const { data: session } = useAuthSession();
	const { data: status } = useOnboardingStatus();
	if (!session || !status.organization)
		throw new Error("Workspace unavailable.");
	return { userId: session.user.id, organizationId: status.organization.id };
}

export function useWorkspaceSummary() {
	return useSuspenseQuery(workspaceSummaryQueryOptions(useScope()));
}

export function useWorkspaceSettings() {
	return useSuspenseQuery(workspaceSettingsQueryOptions(useScope()));
}
