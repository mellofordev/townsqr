import { queryOptions, useSuspenseQuery } from "@tanstack/react-query";
import { getAccountInfo } from "#/functions/account.ts";
import {
	getAuthProviders,
	getCurrentSession,
} from "#/functions/auth-session.ts";
import { providersKey, sessionKey, userKeys } from "#/store/query-keys.ts";

export function authProviderOptions() {
	return queryOptions({
		queryKey: providersKey,
		queryFn: () => getAuthProviders(),
		staleTime: 60_000,
	});
}

export function useAuthProviders() {
	return useSuspenseQuery(authProviderOptions());
}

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

export function accountOptions(userId: string) {
	return queryOptions({
		queryKey: userKeys(userId).account,
		queryFn: () => getAccountInfo(),
		staleTime: 30_000,
	});
}
