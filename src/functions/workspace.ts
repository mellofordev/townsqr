import { createServerFn } from "@tanstack/react-start";
import { and, asc, eq } from "drizzle-orm";
import { z } from "zod";
import { getWorkspaceDb } from "#/db/index.ts";
import { organizationChannel } from "#/db/schema/workspace.ts";
import { organization, organizationMember } from "#/db/schema.ts";
import { avatarFor } from "#/lib/avatar.ts";
import {
	assertCanManageWorkspace,
	canManageWorkspace,
	visibleChannel,
} from "#/server/authorization/workspace.ts";
import {
	createRequestContext,
	getWorkspaceContext,
	requireSession,
	requireWorkspace,
	selectWorkspace,
} from "#/server/context.ts";
import { workspacePeople } from "#/server/people.ts";
import { provisionWorkspace } from "#/server/provision-workspace.ts";
import { notify } from "#/server/realtime.ts";
import { channelId, workspaceId, workspaceTarget } from "#/types/model.ts";
import { newWorkspace, workspaceRename } from "#/types/workspace.ts";

export const createWorkspace = createServerFn({ method: "POST" })
	.validator(newWorkspace)
	.handler(async ({ data }) => {
		const ctx = await createRequestContext();
		const existing = await getWorkspaceContext(ctx);
		const workspace = existing ?? (await provisionWorkspace(ctx, data));
		return { organizationId: workspace.id };
	});

export const switchWorkspace = createServerFn({ method: "POST" })
	.validator(workspaceTarget)
	.handler(async ({ data }) => {
		const ctx = await createRequestContext();
		const workspace = await requireWorkspace(ctx, data.organizationId);
		await selectWorkspace(ctx.core, {
			userId: requireSession(ctx).user.id,
			organizationId: workspace.id,
		});
	});

export const renameWorkspace = createServerFn({ method: "POST" })
	.validator(workspaceRename)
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

export const getWorkspacePeople = createServerFn({ method: "GET" })
	.validator(workspaceTarget)
	.handler(async ({ data }) => {
		const ctx = await createRequestContext();
		const workspace = await requireWorkspace(ctx, data.organizationId);
		return workspacePeople(ctx.core, workspace);
	});
