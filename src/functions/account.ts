import { createServerFn } from "@tanstack/react-start";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { account } from "#/db/schema.ts";
import { createRequestContext, requireSession } from "#/server/context.ts";

export const getAccountInfo = createServerFn({ method: "GET" }).handler(
	async () => {
		const ctx = await createRequestContext();
		const { user } = requireSession(ctx);
		const providers = await ctx.core
			.select({ id: account.providerId })
			.from(account)
			.where(eq(account.userId, user.id));
		return {
			createdAt: user.createdAt,
			hasPassword: providers.some(({ id }) => id === "credential"),
			hasGoogle: providers.some(({ id }) => id === "google"),
		};
	},
);

export const updateAvatar = createServerFn({ method: "POST" })
	.validator(z.instanceof(FormData))
	.handler(async ({ data }) => {
		const { saveAvatar } = await import("#/server/avatar.ts");
		await saveAvatar(data);
	});
