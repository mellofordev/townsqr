import { type AppEnv, getEnv } from "#/core/env.ts";
import { appError } from "#/core/errors.ts";
import { type CoreDatabase, getCoreDb } from "#/db/client.ts";
import type { auth } from "#/modules/auth/auth.ts";

export type AuthSession = Awaited<ReturnType<typeof auth.api.getSession>>;

export interface RequestContext {
	core: CoreDatabase;
	env: AppEnv;
	session: AuthSession;
}

export async function createRequestContext(
	headers: Headers,
): Promise<RequestContext> {
	const { auth } = await import("#/modules/auth/auth.ts");
	const session = await auth.api.getSession({ headers });
	const env = getEnv();
	return { core: getCoreDb(env), env, session };
}

export function requireSession(ctx: RequestContext) {
	if (!ctx.session) {
		throw appError("AUTH_REQUIRED", 401, "You need to be signed in.");
	}
	return ctx.session;
}
