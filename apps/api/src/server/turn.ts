import { iceServers } from "@townsqr/contract/realtime";
import { z } from "zod";
import type { AppEnv } from "#/server/env.ts";

const credentials = z.object({ iceServers });

// Only the joining socket receives its temporary credentials. Never serialize
// either the long-lived key or this response into a socket attachment.
export async function townIceServers(
	env: Pick<AppEnv, "TURN_KEY_ID" | "TURN_KEY_API_TOKEN">,
) {
	const { TURN_KEY_ID: key, TURN_KEY_API_TOKEN: token } = env;
	if (!key || !token) return;
	try {
		const response = await fetch(
			`https://rtc.live.cloudflare.com/v1/turn/keys/${encodeURIComponent(key)}/credentials/generate-ice-servers`,
			{
				method: "POST",
				headers: {
					Authorization: `Bearer ${token}`,
					"Content-Type": "application/json",
				},
				body: JSON.stringify({ ttl: 14_400 }),
				signal: AbortSignal.timeout(3500),
			},
		);
		if (response.ok) return credentials.parse(await response.json()).iceServers;
	} catch {
		// Direct connections still work if the credential service is down.
	}
	console.warn("Town TURN credentials unavailable. Using STUN only.");
	return undefined;
}
