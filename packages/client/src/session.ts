import { queryOptions } from "@tanstack/react-query";
import type { Api } from "./api.ts";
import { providersKey, sessionKey, userKeys } from "./query-keys.ts";

export function authProviderOptions(api: Api) {
	return queryOptions({
		queryKey: providersKey,
		queryFn: () => api.session.providers(),
		staleTime: 60_000,
	});
}

export function sessionOptions(api: Api) {
	return queryOptions({
		queryKey: sessionKey,
		queryFn: () => api.session.get(),
		retry: false,
		staleTime: 30 * 1000,
		gcTime: 30 * 60 * 1000,
		refetchOnWindowFocus: true,
	});
}

export function accountOptions(api: Api, userId: string) {
	return queryOptions({
		queryKey: userKeys(userId).account,
		queryFn: () => api.account.get(),
		staleTime: 30_000,
	});
}
