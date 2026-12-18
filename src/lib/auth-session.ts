import { queryOptions, useSuspenseQuery } from "@tanstack/react-query";
import { createServerFn } from "@tanstack/react-start";
import { providersKey, sessionKey } from "#/lib/query-keys.ts";

import { createRequestContext } from "#/server/context.ts";

export const getAuthProviders = createServerFn({ method: "GET" }).handler(
	async () => {
		const { auth } = await import("#/lib/auth.ts");
		return { google: Boolean(auth.options.socialProviders?.google) };
	},
);

export function useAuthProviders() {
	return useSuspenseQuery({
		queryKey: providersKey,
		queryFn: () => getAuthProviders(),
		staleTime: 60_000,
	});
}

export const getCurrentSession = createServerFn({ method: "GET" }).handler(
	async () => {
		const ctx = await createRequestContext();

		if (!ctx.session) return null;
		const { id, name } = ctx.session.user;
		return { id, name };
	},
);

export function authSessionQueryOptions() {
	return queryOptions({
		queryKey: sessionKey,
		queryFn: () => getCurrentSession(),
		retry: false,
		staleTime: 30 * 1000,
		gcTime: 30 * 60 * 1000,
		refetchOnWindowFocus: true,
	});
}
