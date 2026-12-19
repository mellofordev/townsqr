import { eq } from "drizzle-orm";
import { account as accountTable } from "#/db/schema.ts";
import { saveAvatar } from "#/server/avatar.ts";
import { requireSession } from "#/server/context.ts";
import { os } from "./base.ts";

export const session = {
	get: os.session.get.handler(({ context: { ctx } }) => {
		if (!ctx.session) return null;
		const { id, name } = ctx.session.user;
		return { id, name };
	}),
	providers: os.session.providers.handler(async () => {
		const { auth } = await import("#/server/auth.ts");
		return { google: Boolean(auth.options.socialProviders?.google) };
	}),
};

export const account = {
	get: os.account.get.handler(async ({ context: { ctx } }) => {
		const { user } = requireSession(ctx);
		const providers = await ctx.core
			.select({ id: accountTable.providerId })
			.from(accountTable)
			.where(eq(accountTable.userId, user.id));
		return {
			createdAt: user.createdAt,
			hasPassword: providers.some(({ id }) => id === "credential"),
			hasGoogle: providers.some(({ id }) => id === "google"),
		};
	}),
	setAvatar: os.account.setAvatar.handler(({ input, context: { ctx } }) =>
		saveAvatar(ctx, input),
	),
};
