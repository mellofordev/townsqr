import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { bearer } from "better-auth/plugins";
import { getCoreDb } from "#/db/index.ts";
import * as schema from "#/db/schema.ts";
import { getEnv, getEnvValue } from "#/server/env.ts";

const clientId = getEnvValue("GOOGLE_CLIENT_ID");
const clientSecret = getEnvValue("GOOGLE_CLIENT_SECRET");

export const auth = betterAuth({
	appName: "TownSqr",
	baseURL: getEnvValue("BETTER_AUTH_URL"),
	basePath: "/api/auth",
	database: drizzleAdapter(getCoreDb(getEnv()), {
		provider: "sqlite",
		transaction: false,
		schema,
	}),
	emailAndPassword: {
		enabled: true,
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
	// Web uses the session cookie. Desktop and mobile clients send the same
	// session token as a bearer header.
	plugins: [bearer()],
});
