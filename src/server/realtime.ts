import { getCoreDb } from "#/db/index.ts";
import { channelId, workspaceId } from "#/lib/model.ts";
import { canManageWorkspace } from "#/server/authorization/workspace.ts";
import { type AppEnv, getEnv } from "#/server/env.ts";

export type Viewer = {
	organizationId: string;
	channelId: string | null;
	memberId: string;
	manager: boolean;
	sessionId: string;
	expiresAt: number;
	name: string;
};

export type Change =
	| { type: "feed.changed"; channelId: string }
	| { type: "workspace.changed"; resetChannel?: string };

type Placement = { id: string; databaseBinding: string };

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
	if (request.headers.get("Origin") !== url.origin)
		return new Response(null, { status: 403 });
	const org = workspaceId.safeParse(url.searchParams.get("workspace"));
	const channel = channelId
		.nullable()
		.safeParse(url.searchParams.get("channel"));
	if (!org.success || !channel.success)
		return new Response(null, { status: 400 });
	if (!env.WORKSPACE_ROOMS) return new Response(null, { status: 503 });

	const [{ auth }, { getWorkspaceContext }] = await Promise.all([
		import("#/lib/auth.ts"),
		import("#/server/context.ts"),
	]);
	const login = await auth.api.getSession({ headers: request.headers });
	if (!login) return new Response(null, { status: 401 });
	const workspace = await getWorkspaceContext(
		{ env, core: getCoreDb(env), session: login },
		org.data,
	);
	if (!workspace) return new Response(null, { status: 404 });
	const viewer: Viewer = {
		organizationId: workspace.id,
		channelId: channel.data,
		memberId: workspace.memberId,
		manager: canManageWorkspace(workspace.memberRole),
		sessionId: login.session.id,
		expiresAt: login.session.expiresAt.getTime(),
		name: login.user.name.slice(0, 100),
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
