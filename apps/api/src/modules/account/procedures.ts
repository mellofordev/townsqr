import { and, eq } from "drizzle-orm";
import { requireSession } from "#/core/context.ts";
import { appError } from "#/core/errors.ts";
import { os } from "#/core/procedure.ts";
import type { CoreDatabase } from "#/db/client.ts";
import {
	account as accountTable,
	organization,
	organizationMember,
	user as userTable,
} from "#/db/schema/core.ts";
import { memberChanged } from "#/engine/client.ts";
import { photoPrefix, saveAvatar } from "#/modules/account/avatar.ts";
import { savePresence } from "#/modules/account/presence.ts";
import { agentPhotos } from "#/modules/agents/profile.ts";
import {
	deleteStoredFiles,
	destroyWorkspace,
} from "#/modules/workspaces/destroy.ts";
import { activeMemberships } from "#/modules/workspaces/membership.ts";

// Matches Better Auth's default fresh-session window for sensitive actions.
const freshSessionAge = 24 * 60 * 60 * 1000;

function ownedWorkspaces(core: CoreDatabase, userId: string) {
	return core
		.select({ slug: organization.slug, name: organization.name })
		.from(organizationMember)
		.innerJoin(
			organization,
			eq(organization.id, organizationMember.organizationId),
		)
		.where(
			and(
				eq(organizationMember.userId, userId),
				eq(organizationMember.role, "owner"),
				eq(organization.state, "active"),
			),
		);
}

export const session = {
	get: os.session.get.handler(({ context: { ctx } }) => {
		if (!ctx.session) return null;
		const { id, name, email } = ctx.session.user;
		return { id, name, email };
	}),
	providers: os.session.providers.handler(async () => {
		const { auth } = await import("#/modules/auth/auth.ts");
		return { google: Boolean(auth.options.socialProviders?.google) };
	}),
};

export const account = {
	get: os.account.get.handler(async ({ context: { ctx } }) => {
		const { user } = requireSession(ctx);
		const [providers, owned] = await Promise.all([
			ctx.core
				.select({ id: accountTable.providerId })
				.from(accountTable)
				.where(eq(accountTable.userId, user.id)),
			ownedWorkspaces(ctx.core, user.id),
		]);
		return {
			createdAt: user.createdAt,
			hasPassword: providers.some(({ id }) => id === "credential"),
			hasGoogle: providers.some(({ id }) => id === "google"),
			ownedWorkspaces: owned,
		};
	}),
	setAvatar: os.account.setAvatar.handler(({ input, context: { ctx } }) =>
		saveAvatar(ctx, input),
	),
	setPresence: os.account.setPresence.handler(({ input, context: { ctx } }) =>
		savePresence(ctx, input),
	),
	remove: os.account.remove.handler(async ({ input, context: { ctx } }) => {
		const { user, session } = requireSession(ctx);
		const { core, env } = ctx;
		if ((await ownedWorkspaces(core, user.id)).length)
			throw appError(
				"ACCOUNT_OWNS_WORKSPACES",
				409,
				"Delete the workspaces you own before deleting your account.",
			);
		const credential = await core
			.select({ hash: accountTable.password })
			.from(accountTable)
			.where(
				and(
					eq(accountTable.userId, user.id),
					eq(accountTable.providerId, "credential"),
				),
			)
			.get();
		if (credential?.hash) {
			const { auth } = await import("#/modules/auth/auth.ts");
			const { password } = await auth.$context;
			const valid =
				!!input.password &&
				(await password.verify({
					hash: credential.hash,
					password: input.password,
				}));
			if (!valid)
				throw appError("PASSWORD_INCORRECT", 403, "Incorrect password.");
		} else if (Date.now() - session.createdAt.getTime() > freshSessionAge) {
			throw appError(
				"REAUTH_REQUIRED",
				403,
				"Sign in again to delete your account.",
			);
		}

		const [memberships, photos, unfinished] = await Promise.all([
			activeMemberships(core, user.id),
			agentPhotos(core, eq(organizationMember.userId, user.id)),
			core
				.select({ id: organization.id })
				.from(organization)
				.where(
					and(
						eq(organization.createdByUserId, user.id),
						eq(organization.state, "provisioning"),
					),
				),
		]);
		// A setup that never activated still references the account.
		for (const workspace of unfinished)
			await destroyWorkspace(core, env, workspace);
		// Sessions, sign-in methods, memberships and their invitations cascade.
		await core.delete(userTable).where(eq(userTable.id, user.id));
		await Promise.all([
			deleteStoredFiles(env, [`${photoPrefix(user.id)}/`, ...photos]),
			...memberships.map((workspace) =>
				memberChanged(env, workspace.id, workspace.memberId, null),
			),
		]);
	}),
};
