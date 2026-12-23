import { useSuspenseQuery } from "@tanstack/react-query";
import { authProviderOptions } from "@townsqr/client/session";
import { api } from "#/lib/api.ts";

export function useAuthProviders() {
	return useSuspenseQuery(authProviderOptions(api));
}
