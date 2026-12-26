import { expect, test, vi } from "vitest";
import type { EmailBinding } from "#/core/env.ts";
import {
	api,
	background,
	client,
	env,
	itemAt,
	login,
	setup,
	summary,
} from "./fixtures.ts";

const origin = "http://localhost:3000";

function useEmail() {
	const send = vi
		.fn<EmailBinding["send"]>()
		.mockResolvedValue({ messageId: "test" });
	env.EMAIL = { send };
	env.EMAIL_FROM = "TownSqr <notifications@townsqr.test>";
	return send;
}

async function sent(send: ReturnType<typeof useEmail>) {
	await Promise.all(background);
	return send.mock.calls.map(([message]) => message);
}

async function auth(path: string, body: object, cookie = "") {
	const { auth } = await import("#/modules/auth/auth.ts");
	return auth.handler(
		new Request(`${origin}/api/auth${path}`, {
			method: "POST",
			headers: { "Content-Type": "application/json", Origin: origin, cookie },
			body: JSON.stringify(body),
		}),
	);
}

test("a new account gets a welcome email", async () => {
	const send = useEmail();
	await login("ana");
	expect(await sent(send)).toMatchObject([
		{
			from: { name: "TownSqr", email: "notifications@townsqr.test" },
			to: "ana@example.com",
			subject: "Welcome to TownSqr",
			text: expect.stringContaining(`Open TownSqr: ${origin}/`),
		},
	]);
});

test("a password reset link sets a new password, signs out other sessions and confirms the change", async () => {
	const send = useEmail();
	const session = await login("ana");
	send.mockClear();
	const unknown = await auth("/request-password-reset", {
		email: "nobody@example.com",
		redirectTo: "/reset-password",
	});
	expect(unknown.status).toBe(200);
	expect(await sent(send)).toEqual([]);

	const request = await auth("/request-password-reset", {
		email: "ana@example.com",
		redirectTo: "/reset-password",
	});
	expect(request.status).toBe(200);
	const reset = itemAt(await sent(send));
	expect(reset).toMatchObject({
		to: "ana@example.com",
		subject: "Reset your TownSqr password",
	});
	const link = String(reset.text).match(/Choose a new password: (\S+)/)?.[1];
	expect.assert(link);
	const { auth: handler } = await import("#/modules/auth/auth.ts");
	const opened = await handler.handler(new Request(link));
	const location = new URL(String(opened.headers.get("location")), origin);
	expect(location.pathname).toBe("/reset-password");
	const token = location.searchParams.get("token");
	expect.assert(token);

	send.mockClear();
	const changed = await auth("/reset-password", {
		newPassword: "brand-new-passphrase",
		token,
	});
	expect(changed.status).toBe(200);
	expect(await sent(send)).toMatchObject([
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
	const send = useEmail();
	const cookie = await login("ana");
	send.mockClear();
	const wrong = await auth(
		"/change-password",
		{ currentPassword: "not-my-password", newPassword: "brand-new-passphrase" },
		cookie,
	);
	expect(wrong.status).toBe(400);
	expect(await sent(send)).toEqual([]);
	const right = await auth(
		"/change-password",
		{
			currentPassword: "example-passphrase",
			newPassword: "brand-new-passphrase",
		},
		cookie,
	);
	expect(right.status).toBe(200);
	expect(await sent(send)).toMatchObject([
		{
			to: "ana@example.com",
			subject: "Your TownSqr password was changed",
		},
	]);
});

test("Cloudflare receives one invitation per new address with a reply-to and join link", async () => {
	await login("owner");
	const data = await setup("Studio");
	const send = useEmail();
	env.EMAIL_FROM = "hello@townsqr.test";
	const result = await api.members.invite({
		...data,
		emails: [
			"Ana@example.com",
			"ana@example.com",
			"owner@example.com",
			"kai@example.com",
		],
	});
	expect(result.alreadyMembers).toEqual(["owner@example.com"]);
	expect(result.invitations).toEqual([
		{ email: "ana@example.com", code: expect.any(String), emailed: true },
		{ email: "kai@example.com", code: expect.any(String), emailed: true },
	]);
	expect(send).toHaveBeenCalledTimes(2);
	const link = `${origin}/join/${itemAt(result.invitations).code}`;
	expect(itemAt(send.mock.calls)[0]).toMatchObject({
		from: "hello@townsqr.test",
		to: "ana@example.com",
		replyTo: "owner@example.com",
		subject: "owner invited you to Studio on TownSqr",
		text: expect.stringContaining(link),
		html: expect.stringContaining(link),
	});
});

test("a recipient rejected by the plan can still use the saved invitation link", async () => {
	await login("owner");
	const data = await setup("Studio");
	const send = useEmail();
	const code = "E_RECIPIENT_PLAN_RESTRICTED";
	send.mockRejectedValueOnce(
		Object.assign(new Error("lee@example.com"), { code }),
	);
	const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
	const result = await api.members.invite({
		...data,
		emails: ["lee@example.com", "kai@example.com"],
	});
	expect(result.invitations).toEqual([
		{ email: "lee@example.com", code: expect.any(String), emailed: false },
		{ email: "kai@example.com", code: expect.any(String), emailed: true },
	]);
	expect(warn).toHaveBeenCalledWith("Email delivery failed", code);
	const inviteCode = itemAt(result.invitations).code;
	expect(await api.workspaces.previewInvite({ inviteCode })).toMatchObject({
		workspace: "Studio",
		email: "lee@example.com",
	});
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
		slug: studio.slug,
		inviter: null,
		email: null,
	});
	expect(await preview(personal.code)).toEqual({
		workspace: "Studio",
		slug: studio.slug,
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
