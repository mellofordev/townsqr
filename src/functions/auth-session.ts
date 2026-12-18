import { createServerFn } from "@tanstack/react-start";
import { createRequestContext } from "#/server/context.ts";

export const getAuthProviders = createServerFn({ method: "GET" }).handler(
	async () => {
		const { auth } = await import("#/server/auth.ts");
		return { google: Boolean(auth.options.socialProviders?.google) };
	},
);

export const getCurrentSession = createServerFn({ method: "GET" }).handler(
	async () => {
		const ctx = await createRequestContext();

		if (!ctx.session) return null;
		const { id, name } = ctx.session.user;
		return { id, name };
	},
);
