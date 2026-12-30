import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { createAuthMiddleware, isAPIError } from "better-auth/api";
import { bearer } from "better-auth/plugins";
import { getEnv, getEnvValue } from "#/core/env.ts";
import { getCoreDb } from "#/db/client.ts";
import * as schema from "#/db/schema/core.ts";
import { appOrigin, sendInBackground } from "#/modules/email/send.ts";
import {
	passwordChangedEmail,
	resetPasswordEmail,
	welcomeEmail,
} from "#/modules/email/templates.ts";
import { desktopSignIn } from "./desktop.ts";

const clientId = getEnvValue("GOOGLE_CLIENT_ID");
const origin = appOrigin();

function passwordChanged(to: string) {
	if (origin) sendInBackground(passwordChangedEmail({ origin, to }));
}
const clientSecret = getEnvValue("GOOGLE_CLIENT_SECRET");

export const auth = betterAuth({
	appName: "Townsqr",
	baseURL: getEnvValue("BETTER_AUTH_URL"),
	basePath: "/api/auth",
	database: drizzleAdapter(getCoreDb(getEnv()), {
		provider: "sqlite",
		transaction: false,
		schema,
	}),
	emailAndPassword: {
		enabled: true,
		revokeSessionsOnPasswordReset: true,
		sendResetPassword: async ({ user, url }) => {
			sendInBackground(resetPasswordEmail({ to: user.email, url }));
		},
		onPasswordReset: async ({ user }) => passwordChanged(user.email),
	},
	databaseHooks: {
		user: {
			create: {
				after: async (user) => {
					if (origin)
						sendInBackground(
							welcomeEmail({ origin, to: user.email, name: user.name }),
						);
				},
			},
		},
	},
	hooks: {
		after: createAuthMiddleware(async (ctx) => {
			const { returned, session } = ctx.context;
			if (ctx.path === "/change-password" && session && !isAPIError(returned))
				passwordChanged(session.user.email);
		}),
	},
	account: {
		accountLinking: {
			enabled: true,
			trustedProviders: ["google"],
			requireLocalEmailVerified: false,
		},
	},
	socialProviders:
		clientId && clientSecret ? { google: { clientId, clientSecret } } : {},
	secret: getEnvValue("BETTER_AUTH_SECRET"),
	// Unexpected errors reach the Worker's handler instead of an empty 500.
	onAPIError: { throw: true },
	// Web and desktop use the session cookie. Mobile sends the same session token
	// as a bearer header.
	plugins: [bearer(), desktopSignIn()],
});
