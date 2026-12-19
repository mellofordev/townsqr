import type { WorkspaceId } from "@townsqr/contract/model";
import { townSnapshot } from "@townsqr/contract/realtime";
import { and, eq, gt } from "drizzle-orm";
import { getCoreDb } from "#/db/index.ts";
import { session, user } from "#/db/schema.ts";
import { canManageWorkspace } from "#/server/authorization/workspace.ts";
import { avatarFor } from "#/server/avatar-url.ts";
import { findMembership, type WorkspaceContext } from "#/server/context.ts";
import { type AppEnv, getEnv, getEnvValue } from "#/server/env.ts";
import { verifyTicket } from "#/server/realtime-ticket.ts";
import type { Change, Viewer } from "#/server/room-protocol.ts";

type Placement = Pick<WorkspaceContext, "id" | "databaseBinding">;

// This snapshot is used only for rendering. Joining always checks the live
// socket roster again, including the exact post ID of this Town.
export async function townCounts(workspaceId: WorkspaceId) {
	const rooms = getEnv().WORKSPACE_ROOMS;
	if (!rooms) return null;
	try {
		const response = await rooms
			.getByName(workspaceId)
			.fetch("https://room/towns");
		if (response.ok) return townSnapshot.parse(await response.json());
	} catch (error) {
		console.warn("Could not read Town counts", error);
	}
	return null;
}

// Called only by server-side writers, after the D1 commit. A notification failure
// must never turn a successful write into a retry that duplicates the post.
export async function notify(workspace: Placement, change: Change) {
	try {
		const rooms = getEnv().WORKSPACE_ROOMS;
		if (!rooms) return;
		const response = await rooms
			.getByName(workspace.id)
			.fetch("https://room/change", {
				method: "POST",
				body: JSON.stringify({
					change,
					databaseBinding: workspace.databaseBinding,
				}),
			});
		if (!response.ok) throw new Error("Room rejected notification");
	} catch (error) {
		console.warn("Realtime notification failed", error);
	}
}

export async function upgrade(request: Request, env: AppEnv) {
	const url = new URL(request.url);
	if (
		request.method !== "GET" ||
		request.headers.get("Upgrade")?.toLowerCase() !== "websocket"
	)
		return new Response(null, { status: 426 });
	const secret = getEnvValue("BETTER_AUTH_SECRET");
	if (!secret || !env.WORKSPACE_ROOMS)
		return new Response(null, { status: 503 });
	const claims = await verifyTicket(secret, url.searchParams.get("ticket"));
	if (!claims) return new Response(null, { status: 401 });

	const core = getCoreDb(env);
	const login = await core
		.select({
			name: user.name,
			image: user.image,
			expiresAt: session.expiresAt,
		})
		.from(session)
		.innerJoin(user, eq(user.id, session.userId))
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
		...avatarFor(workspace.memberId, login.image),
	};
	// Only pass server-derived identity to the private DO binding. Never proxy
	// arbitrary paths, headers, client-provided names, or session cookies.
	return env.WORKSPACE_ROOMS.getByName(workspace.id).fetch(
		"https://room/connect",
		{
			headers: {
				Upgrade: "websocket",
				"X-Viewer": encodeURIComponent(JSON.stringify(viewer)),
			},
		},
	);
}
