import { createORPCClient } from "@orpc/client";
import { RPCLink } from "@orpc/client/fetch";
import { SimpleCsrfProtectionLinkPlugin } from "@orpc/client/plugins";
import type { ContractRouterClient } from "@orpc/contract";
import type { Contract } from "@townsqr/contract/contract";

export type Api = ContractRouterClient<Contract>;

export type ApiOptions = {
	// Web passes its own origin. Desktop and mobile pass the deployed origin.
	baseUrl: string;
	// Desktop and mobile send the session token. Web relies on its cookie.
	headers?: () => Record<string, string> | Promise<Record<string, string>>;
	fetch?: (request: Request, init: RequestInit) => Promise<Response>;
};

export function createApi({ baseUrl, headers, fetch }: ApiOptions): Api {
	const link = new RPCLink({
		url: new URL("/api/rpc", baseUrl).href,
		headers: headers ? () => headers() : undefined,
		...(fetch && { fetch }),
		plugins: [new SimpleCsrfProtectionLinkPlugin()],
	});
	return createORPCClient(link);
}

// Media paths in API responses are relative to the API origin.
export function resolveUrl(baseUrl: string, path: string) {
	return new URL(path, baseUrl).href;
}

export function realtimeUrl(baseUrl: string, ticket: string) {
	const url = new URL("/api/realtime", baseUrl);
	url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
	url.searchParams.set("ticket", ticket);
	return url.href;
}
