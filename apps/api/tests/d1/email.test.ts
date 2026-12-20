import { expect, test, vi } from "vitest";
import {
	api,
	background,
	client,
	env,
	login,
	setup,
	summary,
} from "./fixtures.ts";

const origin = "http://localhost:3000";

function useResend() {
	env.RESEND_API_KEY = "re_test";
	env.EMAIL_FROM = "TownSqr <notifications@townsqr.test>";
	return vi
		.spyOn(globalThis, "fetch")
		.mockImplementation(async () => new Response("{}", { status: 200 }));
}

async function sent(fetch: ReturnType<typeof useResend>) {
	await Promise.all(background);
	return fetch.mock.calls.map(([, init]) => JSON.parse(String(init?.body)));
}

async function auth(path: string, body: object, cookie = "") {
	const { auth } = await import("#/server/auth.ts");
	return auth.handler(
		new Request(`${origin}/api/auth${path}`, {
			method: "POST",
			headers: { "Content-Type": "application/json", Origin: origin, cookie },
			body: JSON.stringify(body),
		}),
	);
}

test("a new account gets a welcome email", async () => {
	const fetch = useResend();
	await login("ana");
	expect(await sent(fetch)).toMatchObject([
		{
			from: env.EMAIL_FROM,
			to: ["ana@example.com"],
			subject: "Welcome to TownSqr",
			text: expect.stringContaining(`Open TownSqr: ${origin}/`),
		},
	]);
});

test("a password reset link sets a new password, signs out other sessions and confirms the change", async () => {
	const fetch = useResend();
	const session = await login("ana");
	fetch.mockClear();
	const unknown = await auth("/request-password-reset", {
		email: "nobody@example.com",
		redirectTo: "/reset-password",
	});
	expect(unknown.status).toBe(200);
	expect(await sent(fetch)).toEqual([]);

	const request = await auth("/request-password-reset", {
		email: "ana@example.com",
		redirectTo: "/reset-password",
	});
	expect(request.status).toBe(200);
	const [reset] = await sent(fetch);
	expect(reset).toMatchObject({
		to: ["ana@example.com"],
		subject: "Reset your TownSqr password",
	});
	const link = String(reset.text).match(/Choose a new password: (\S+)/)?.[1];
	expect.assert(link);
	const { auth: handler } = await import("#/server/auth.ts");
	const opened = await handler.handler(new Request(link));
	const location = new URL(String(opened.headers.get("location")), origin);
	expect(location.pathname).toBe("/reset-password");
	const token = location.searchParams.get("token");
	expect.assert(token);

	fetch.mockClear();
	const changed = await auth("/reset-password", {
		newPassword: "brand-new-passphrase",
		token,
	});
	expect(changed.status).toBe(200);
	expect(await sent(fetch)).toMatchObject([
		{ subject: "Your TownSqr password was changed" },
	]);
	expect(
		(await auth("/reset-password", { newPassword: "another-one!", token }))
			.status,
	).toBe(400);
	client.cookie = session;
	expect(await api.session.get()).toBeNull();
	expect(
		(
			await auth("/sign-in/email", {
				email: "ana@example.com",
				password: "brand-new-passphrase",
			})
		).status,
	).toBe(200);
});

test("changing the password in settings sends a security notice only on success", async () => {
	const fetch = useResend();
	const cookie = await login("ana");
	fetch.mockClear();
	const wrong = await auth(
		"/change-password",
		{ currentPassword: "not-my-password", newPassword: "brand-new-passphrase" },
		cookie,
	);
	expect(wrong.status).toBe(400);
	expect(await sent(fetch)).toEqual([]);
	const right = await auth(
		"/change-password",
		{
			currentPassword: "example-passphrase",
			newPassword: "brand-new-passphrase",
		},
		cookie,
	);
	expect(right.status).toBe(200);
	expect(await sent(fetch)).toMatchObject([
		{
			to: ["ana@example.com"],
			subject: "Your TownSqr password was changed",
		},
	]);
});

test("anyone holding an invite code can preview the workspace before signing in", async () => {
	await login("owner");
	const data = await setup("Studio");
	const studio = await summary();
	expect.assert(studio?.inviteCode);
	const [personal] = (
		await api.members.invite({ ...data, emails: ["bob@example.com"] })
	).invitations;
	expect.assert(personal);
	client.cookie = "";
	const preview = (inviteCode: string) =>
		api.workspaces.previewInvite({ inviteCode });
	expect(await preview(studio.inviteCode)).toEqual({
		workspace: "Studio",
		inviter: null,
		email: null,
	});
	expect(await preview(personal.code)).toEqual({
		workspace: "Studio",
		inviter: "owner",
		email: "bob@example.com",
	});
	await expect(preview("NOTAREALCODE")).rejects.toMatchObject({ status: 404 });
	await login("owner", "sign-in");
	await api.members.changeSharedInvite({ ...data, action: "disable" });
	await expect(preview(studio.inviteCode)).rejects.toMatchObject({
		status: 404,
	});
});
