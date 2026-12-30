import type { BetterAuthPlugin } from "better-auth";
import { createAuthEndpoint, sessionMiddleware } from "better-auth/api";
import { setSessionCookie } from "better-auth/cookies";
import { generateRandomString } from "better-auth/crypto";
import { z } from "zod";

const codeLifetime = 2 * 60 * 1000;
const secret = z.string().regex(/^[\w-]{43}$/);
const pendingSignIn = z.object({ userId: z.string(), challenge: secret });

async function digest(value: string) {
	const bytes = await crypto.subtle.digest(
		"SHA-256",
		new TextEncoder().encode(value),
	);
	return btoa(String.fromCharCode(...new Uint8Array(bytes)))
		.replaceAll("+", "-")
		.replaceAll("/", "_")
		.replaceAll("=", "");
}

const identifier = async (code: string) => `desktop:${await digest(code)}`;

// The desktop app signs in through the system browser. The browser trades its
// session for a single-use code, which only the app holding the verifier behind
// `challenge` can redeem for a session of its own.
export function desktopSignIn() {
	return {
		id: "desktop-sign-in",
		endpoints: {
			createDesktopCode: createAuthEndpoint(
				"/desktop/code",
				{
					method: "POST",
					use: [sessionMiddleware],
					body: z.object({ challenge: secret }),
				},
				async (ctx) => {
					const code = generateRandomString(43, "a-z", "A-Z", "0-9");
					await ctx.context.internalAdapter.createVerificationValue({
						identifier: await identifier(code),
						value: JSON.stringify({
							userId: ctx.context.session.user.id,
							challenge: ctx.body.challenge,
						}),
						expiresAt: new Date(Date.now() + codeLifetime),
					});
					return ctx.json({ code });
				},
			),
			redeemDesktopCode: createAuthEndpoint(
				"/desktop/session",
				{
					method: "POST",
					body: z.object({ code: secret, verifier: secret }),
				},
				async (ctx) => {
					const { internalAdapter } = ctx.context;
					const stored = await internalAdapter.consumeVerificationValue(
						await identifier(ctx.body.code),
					);
					const rejected = ctx.error("BAD_REQUEST", {
						message: "This sign-in has expired. Try again.",
					});
					if (!stored || stored.expiresAt < new Date()) throw rejected;
					const pending = pendingSignIn.parse(JSON.parse(stored.value));
					if ((await digest(ctx.body.verifier)) !== pending.challenge)
						throw rejected;
					const user = await internalAdapter.findUserById(pending.userId);
					if (!user) throw rejected;
					const session = await internalAdapter.createSession(user.id);
					await setSessionCookie(ctx, { session, user });
					return ctx.json({ signedIn: true });
				},
			),
		},
	} satisfies BetterAuthPlugin;
}
