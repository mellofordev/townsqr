import { expect, test, vi } from "vitest";
import { getAccountInfo, updateAvatar } from "#/functions/account.ts";
import { getAuthProviders } from "#/functions/auth-session.ts";
import { getFeed, publish } from "#/functions/feed.ts";
import { acceptOrganizationInvite } from "#/functions/invites.ts";
import { getWorkspaceSummary } from "#/functions/workspace.ts";
import { serveAvatar } from "#/server/avatar.ts";
import { client, env, itemAt, login, setup } from "./fixtures.ts";

test("Google sign-in stays hidden without both OAuth credentials", async () => {
	vi.stubEnv("GOOGLE_CLIENT_ID", undefined);
	vi.stubEnv("GOOGLE_CLIENT_SECRET", undefined);
	expect(await getAuthProviders()).toEqual({ google: false });
	vi.resetModules();
	env.GOOGLE_CLIENT_ID = "test-client.apps.googleusercontent.com";
	env.GOOGLE_CLIENT_SECRET = "  ";
	expect(await getAuthProviders()).toEqual({ google: false });
});

test("configured Google sign-in exposes only availability and starts OAuth", async () => {
	env.GOOGLE_CLIENT_ID = "test-client.apps.googleusercontent.com";
	env.GOOGLE_CLIENT_SECRET = "test-client-secret";
	expect(await getAuthProviders()).toEqual({ google: true });
	const { auth } = await import("#/server/auth.ts");
	const origin = "http://localhost:3000";
	const response = await auth.handler(
		new Request(`${origin}/api/auth/sign-in/social`, {
			method: "POST",
			headers: { "Content-Type": "application/json", Origin: origin },
			body: JSON.stringify({ provider: "google", callbackURL: "/" }),
		}),
	);
	expect(response.status).toBe(200);
	const location = response.headers.get("location");
	expect.assert(location);
	const url = new URL(location);
	expect(url.origin).toBe("https://accounts.google.com");
	expect(url.searchParams.get("client_id")).toBe(env.GOOGLE_CLIENT_ID);
	expect(url.searchParams.get("redirect_uri")).toBe(
		`${origin}/api/auth/callback/google`,
	);
	expect(location).not.toContain(env.GOOGLE_CLIENT_SECRET);
});

test("account settings require a session and expose only sign-in methods and the join date", async () => {
	await expect(getAccountInfo()).rejects.toMatchObject({ status: 401 });
	await login("profile");
	expect(await getAccountInfo()).toEqual({
		hasGoogle: false,
		hasPassword: true,
		createdAt: expect.any(Date),
	});
});

test("profile photos follow workspace membership and are retired on replacement or removal", async () => {
	const upload = (bytes: Uint8Array<ArrayBuffer>) => {
		const data = new FormData();
		data.set("photo", new File([bytes], "photo.jpg", { type: "image/jpeg" }));
		return updateAvatar({ data });
	};
	const read = (url: string) =>
		serveAvatar(new Request(new URL(url, "http://localhost:3000")));
	const stored = async () =>
		(await env.ATTACHMENTS?.list({ prefix: "avatars/" }))?.objects;
	const jpeg = new Uint8Array([255, 216, 255, 224, 0, 2, 255, 217]);
	await expect(upload(jpeg)).rejects.toMatchObject({ status: 401 });
	const owner = await login("artist");
	const { organizationId } = await setup("Studio");
	const studio = await getWorkspaceSummary();
	expect.assert(studio?.inviteCode);
	const channelId = itemAt(studio.channels).id;
	await publish({
		data: {
			organizationId,
			body: "Hello",
			target: { kind: "channel", channelId },
		},
	});
	await expect(upload(new TextEncoder().encode("<svg/>"))).rejects.toThrow();
	await expect(upload(new Uint8Array(256 * 1024 + 1))).rejects.toThrow();
	expect(await stored()).toHaveLength(0);
	await upload(jpeg);
	const url = (await getWorkspaceSummary())?.user.image;
	expect.assert(url);
	const response = await read(url);
	expect(response.headers.get("Content-Type")).toBe("image/jpeg");
	expect(new Uint8Array(await response.arrayBuffer())).toEqual(jpeg);
	client.cookie = "";
	expect((await read(url)).status).toBe(404);
	await login("reader");
	expect((await read(url)).status).toBe(404);
	await acceptOrganizationInvite({ data: { inviteCode: studio.inviteCode } });
	expect((await read(url)).status).toBe(200);
	const feed = await getFeed({
		data: { organizationId, channelId, before: null },
	});
	expect(itemAt(feed.posts).authorImage).toBe(url);
	expect((await getWorkspaceSummary())?.user.image).toBeUndefined();

	client.cookie = owner;
	await upload(jpeg);
	const next = (await getWorkspaceSummary())?.user.image;
	expect.assert(next);
	expect(next).not.toBe(url);
	expect((await read(url)).status).toBe(404);
	expect(await stored()).toHaveLength(1);
	const remove = new FormData();
	remove.set("remove", "true");
	await updateAvatar({ data: remove });
	expect((await read(next)).status).toBe(404);
	expect((await getWorkspaceSummary())?.user.image).toBeUndefined();
	expect(await stored()).toHaveLength(0);
});
