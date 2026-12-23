import { expect, test, vi } from "vitest";
import { townIceServers } from "#/modules/realtime/turn.ts";

test("TURN is optional and only the temporary credentials reach the client", async () => {
	const servers = [
		{
			urls: ["turns:turn.cloudflare.com:443?transport=tcp"],
			username: "temp",
			credential: "short-lived",
		},
	];
	const fetch = vi.fn(async () =>
		Response.json({ iceServers: servers, secret: "ignored" }),
	);
	vi.stubGlobal("fetch", fetch);
	expect(await townIceServers({})).toBeUndefined();
	expect(fetch).not.toHaveBeenCalled();
	expect(
		await townIceServers({
			TURN_KEY_ID: "test",
			TURN_KEY_API_TOKEN: "private",
		}),
	).toEqual(servers);
	expect(fetch).toHaveBeenCalledExactlyOnceWith(
		"https://rtc.live.cloudflare.com/v1/turn/keys/test/credentials/generate-ice-servers",
		expect.objectContaining({
			method: "POST",
			headers: expect.objectContaining({ Authorization: "Bearer private" }),
		}),
	);
});
