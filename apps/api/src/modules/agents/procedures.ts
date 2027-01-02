import { and, eq, exists, inArray, isNotNull, ne, not, sql } from "drizzle-orm";
import { appError } from "#/core/errors.ts";
import { os } from "#/core/procedure.ts";
import type { CoreDatabase } from "#/db/client.ts";
import { organizationMember, user } from "#/db/schema/core.ts";
import {
	memberChanged,
	runInWorkspace,
	workspaceChanged,
} from "#/engine/client.ts";
import {
	photoPrefix,
	replacePhoto,
	storeFirstPhoto,
} from "#/modules/account/avatar.ts";
import { deleteStoredFiles } from "#/modules/workspaces/destroy.ts";
import {
	requireWorkspace,
	type WorkspaceContext,
} from "#/modules/workspaces/membership.ts";
import { canManageWorkspace } from "#/modules/workspaces/permissions.ts";

function nameTaken(
	core: CoreDatabase,
	workspace: WorkspaceContext,
	name: string,
	except = "",
) {
	return exists(
		core
			.select({ id: organizationMember.id })
			.from(organizationMember)
			.innerJoin(user, eq(user.id, organizationMember.userId))
			.where(
				and(
					eq(organizationMember.organizationId, workspace.id),
					ne(organizationMember.id, except),
					sql`lower(${user.name}) = lower(${name})`,
				),
			),
	);
}

function agentUser(
	core: CoreDatabase,
	workspace: WorkspaceContext,
	memberId: string,
) {
	return and(
		isNotNull(user.agentKind),
		inArray(
			user.id,
			core
				.select({ id: organizationMember.userId })
				.from(organizationMember)
				.where(
					and(
						eq(organizationMember.id, memberId),
						eq(organizationMember.organizationId, workspace.id),
					),
				),
		),
	);
}

const nameConflict = () =>
	appError(
		"AGENT_NAME_TAKEN",
		409,
		"Someone in this workspace already uses this name.",
	);
const missingAgent = () =>
	appError("MEMBER_NOT_FOUND", 404, "This agent is unavailable.");

const create = os.agents.create.handler(
	async ({
		input: { organizationId, kind, name, photo },
		context: { ctx },
	}) => {
		const { core, env } = ctx;
		const workspace = await requireWorkspace(ctx, { id: organizationId });
		const userId = crypto.randomUUID();
		const memberId = crypto.randomUUID();
		const now = Date.now();
		// The membership is copied from the user row, so a taken name adds neither.
		const insert = async (image: string | null) => {
			const [, created] = await core.batch([
				core.insert(user).select(sql`
					select ${userId}, ${name}, ${`${userId}@agents.invalid`}, 0, ${image},
						${now}, ${now}, ${kind}, ${workspace.memberId}
					where ${not(nameTaken(core, workspace, name))}
				`),
				core
					.insert(organizationMember)
					.select(sql`
						select ${memberId}, ${workspace.id}, ${user.id}, 'member', ${now}
						from ${user} where ${eq(user.id, userId)}
					`)
					.returning({ memberId: organizationMember.id }),
			]);
			if (!created.length) throw nameConflict();
		};
		if (photo) await storeFirstPhoto(ctx, userId, photo, insert);
		else await insert(null);
		await workspaceChanged(env, workspace.id);
		return { memberId };
	},
);

const setPhoto = os.agents.setPhoto.handler(
	async ({ input, context: { ctx } }) => {
		const { core, env } = ctx;
		const workspace = await requireWorkspace(ctx, { id: input.organizationId });
		const agent = await core
			.select({ id: user.id, image: user.image })
			.from(user)
			.where(
				and(
					agentUser(core, workspace, input.memberId),
					eq(user.agentOwnerId, workspace.memberId),
				),
			)
			.get();
		if (!agent) throw missingAgent();
		await replacePhoto(ctx, agent, input);
		await workspaceChanged(env, workspace.id);
	},
);

const rename = os.agents.rename.handler(
	async ({ input: { organizationId, memberId, name }, context: { ctx } }) => {
		const { core, env } = ctx;
		const workspace = await requireWorkspace(ctx, { id: organizationId });
		const mine = and(
			agentUser(core, workspace, memberId),
			eq(user.agentOwnerId, workspace.memberId),
		);
		const [renamed] = await core
			.update(user)
			.set({ name, updatedAt: new Date() })
			.where(and(mine, not(nameTaken(core, workspace, name, memberId))))
			.returning({ id: user.id });
		if (!renamed) {
			const found = await core
				.select({ id: user.id })
				.from(user)
				.where(mine)
				.get();
			throw found ? nameConflict() : missingAgent();
		}
		await workspaceChanged(env, workspace.id);
	},
);

const remove = os.agents.remove.handler(
	async ({ input: { organizationId, memberId }, context: { ctx } }) => {
		const { core, env } = ctx;
		const workspace = await requireWorkspace(ctx, { id: organizationId });
		const [removed] = await core
			.delete(user)
			.where(
				and(
					agentUser(core, workspace, memberId),
					canManageWorkspace(workspace.memberRole)
						? undefined
						: eq(user.agentOwnerId, workspace.memberId),
				),
			)
			.returning({ id: user.id });
		if (!removed) throw missingAgent();
		await Promise.all([
			memberChanged(env, workspace.id, memberId, null),
			deleteStoredFiles(env, [`${photoPrefix(removed.id)}/`]),
		]);
	},
);

const claimRun = os.agents.claimRun.handler(({ input, context: { ctx } }) =>
	runInWorkspace(ctx, "agents.claim", input),
);

const keepRun = os.agents.keepRun.handler(({ input, context: { ctx } }) =>
	runInWorkspace(ctx, "agents.keep", input),
);

const reportSteps = os.agents.reportSteps.handler(
	({ input, context: { ctx } }) => runInWorkspace(ctx, "agents.report", input),
);

const finishRun = os.agents.finishRun.handler(({ input, context: { ctx } }) =>
	runInWorkspace(ctx, "agents.finish", input),
);

const useTool = os.agents.useTool.handler(({ input, context: { ctx } }) =>
	runInWorkspace(ctx, "agents.useTool", input),
);

export const agents = {
	create,
	rename,
	setPhoto,
	remove,
	claimRun,
	keepRun,
	reportSteps,
	finishRun,
	useTool,
};
