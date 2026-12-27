import { and, eq, gt } from "drizzle-orm";
import { type AppEnv, getEnvValue } from "#/core/env.ts";
import { getCoreDb } from "#/db/client.ts";
import { session, user, userPresence } from "#/db/schema/core.ts";
import { workspaceStub } from "#/engine/client.ts";
import { avatarFor } from "#/modules/account/avatar-url.ts";
import { presenceFields, presenceFrom } from "#/modules/account/presence.ts";
import type { Viewer } from "#/modules/realtime/protocol.ts";
import { verifyTicket } from "#/modules/realtime/ticket.ts";
import { findMembership } from "#/modules/workspaces/membership.ts";
import { canManageWorkspace } from "#/modules/workspaces/permissions.ts";

export async function upgrade(request: Request, env: AppEnv) {
	const url = new URL(request.url);
	if (
		request.method !== "GET" ||
		request.headers.get("Upgrade")?.toLowerCase() !== "websocket"
	)
		return new Response(null, { status: 426 });
	const secret = getEnvValue("BETTER_AUTH_SECRET");
	if (!secret || !env.WORKSPACES) return new Response(null, { status: 503 });
	const claims = await verifyTicket(secret, url.searchParams.get("ticket"));
	if (!claims) return new Response(null, { status: 401 });

	const core = getCoreDb(env);
	const login = await core
		.select({
			name: user.name,
			image: user.image,
			expiresAt: session.expiresAt,
			...presenceFields,
		})
		.from(session)
		.innerJoin(user, eq(user.id, session.userId))
		.leftJoin(userPresence, eq(userPresence.userId, user.id))
		.where(
			and(
				eq(session.id, claims.sessionId),
				eq(session.userId, claims.userId),
				gt(session.expiresAt, new Date()),
			),
		)
		.get();
	if (!login) return new Response(null, { status: 401 });
	const workspace = await findMembership(core, claims.userId, {
		id: claims.organizationId,
	});
	if (!workspace) return new Response(null, { status: 404 });
	const viewer: Viewer = {
		organizationId: workspace.id,
		channelId: claims.channelId,
		memberId: workspace.memberId,
		manager: canManageWorkspace(workspace.memberRole),
		sessionId: claims.sessionId,
		expiresAt: login.expiresAt.getTime(),
		name: login.name.slice(0, 100),
		presence: presenceFrom(login),
		...avatarFor(workspace.memberId, login.image),
	};
	// Only pass server-derived identity to the private DO binding. Never proxy
	// arbitrary paths, headers, client-provided names, or session cookies.
	return workspaceStub(env, workspace.id).fetch(
		new Request("https://workspace/connect", {
			headers: {
				Upgrade: "websocket",
				"X-Viewer": encodeURIComponent(JSON.stringify(viewer)),
			},
		}),
	);
}
