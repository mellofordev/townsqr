import type {
	WebSocketRequestResponsePair as AutoResponse,
	DurableObjectState,
	WebSocketPair as Pair,
	WebSocket as Socket,
	Request as WorkerRequest,
	Response as WorkerResponse,
} from "@cloudflare/workers-types";
import {
	type ChannelId,
	postId as postIdSchema,
} from "@townsqr/contract/model";
import {
	type Command,
	callLimit,
	command,
	decodeFrame,
	type RoomEvent,
	signalLimit,
	type TownSnapshot,
} from "@townsqr/contract/realtime";
import { eq } from "drizzle-orm";
import type { AppEnv } from "#/core/env.ts";
import { getWorkspaceDb } from "#/db/client.ts";
import { channelMember, organizationChannel } from "#/db/schema/workspace.ts";
import { insertPost } from "#/modules/posts/write.ts";
import {
	type Change,
	type Connection,
	connection,
	notification,
	type Viewer,
	viewer as viewerSchema,
} from "#/modules/realtime/protocol.ts";
import { townAccess, townAccessBatch } from "#/modules/realtime/town-access.ts";
import { townIceServers } from "#/modules/realtime/turn.ts";
import { canManageWorkspace } from "#/modules/workspaces/permissions.ts";

declare const WebSocketPair: typeof Pair;
declare const WebSocketRequestResponsePair: typeof AutoResponse;
declare const Response: typeof WorkerResponse;

function read(ws: Socket) {
	return connection.parse(ws.deserializeAttachment());
}

function save(ws: Socket, state: Connection) {
	ws.serializeAttachment(state);
}

function isParticipant(state: Connection) {
	return "peer" in state;
}

function send(ws: Socket, event: RoomEvent) {
	if (ws.readyState === 1) ws.send(JSON.stringify(event));
}

// One per workspace. Attachments, including the current call membership, survive
// hibernation. Chat history and permissions always come from D1.
export class WorkspaceRoom {
	// A D1 write can yield to a competing start in this object.
	private readonly starting = new Set<ChannelId>();
	// Rebuild lazily from socket attachments after hibernation. A join burst
	// generates offers, answers and ICE for every pair in the channel.
	private readonly routes = new Map<ChannelId, Map<string, Socket>>();

	constructor(
		private ctx: DurableObjectState,
		private env: AppEnv,
	) {
		ctx.setWebSocketAutoResponse(
			new WebSocketRequestResponsePair("ping", "pong"),
		);
	}

	async fetch(request: WorkerRequest) {
		const path = new URL(request.url).pathname;
		// Private Worker binding. The feed only uses counts for posts it has
		// already read through the viewer's D1 visibility filter.
		if (path === "/towns" && request.method === "GET") {
			const counts: TownSnapshot = {};
			for (const ws of this.ctx.getWebSockets()) {
				const state = read(ws);
				if (!isParticipant(state) || ws.readyState !== 1) continue;
				const id = state.town.postId;
				counts[id] = (counts[id] ?? 0) + 1;
			}
			return Response.json(counts);
		}
		if (path === "/change" && request.method === "POST") {
			const parsed = decodeFrame(notification, await request.text());
			if (!parsed) return new Response(null, { status: 400 });
			await this.broadcast(parsed.change, parsed.databaseBinding);
			return new Response(null, { status: 204 });
		}
		const header = request.headers.get("X-Viewer");
		if (
			path !== "/connect" ||
			!header ||
			request.headers.get("Upgrade") !== "websocket"
		)
			return new Response(null, { status: 400 });
		let decoded: string;
		try {
			decoded = decodeURIComponent(header);
		} catch {
			return new Response(null, { status: 400 });
		}
		const viewer = decodeFrame(viewerSchema, decoded);
		if (!viewer) return new Response(null, { status: 400 });
		if (viewer.channelId && !(await townAccess(this.env, viewer)))
			return new Response(null, { status: 404 });

		const { 0: client, 1: ws } = new WebSocketPair();
		this.ctx.acceptWebSocket(ws, viewer.channelId ? [viewer.channelId] : []);
		save(ws, viewer);
		if (viewer.channelId) this.roster(viewer.channelId, ws);
		return new Response(null, { status: 101, webSocket: client });
	}

	private async broadcast(change: Change, databaseBinding: string) {
		const sockets = this.ctx.getWebSockets();
		if (!sockets[0]) return;
		if (change.type === "workspace.deleted") {
			for (const ws of sockets) {
				send(ws, { type: "workspace.removed" });
				this.disconnect(ws, 4003);
			}
			return;
		}
		if (change.type === "dm.changed") {
			// Only workspace observers for the two members need to refresh.
			// No conversation identifier or message content leaves the room.
			for (const ws of sockets) {
				const viewer = read(ws);
				if (viewer.channelId) continue;
				if (viewer.expiresAt <= Date.now()) this.disconnect(ws, 4003);
				else if (
					viewer.memberId === change.senderId ||
					viewer.memberId === change.recipientId
				)
					send(ws, { type: "dm.changed" });
			}
			return;
		}
		const id =
			change.type === "feed.changed" ? change.channelId : change.resetChannel;
		let allowed: Set<string> | undefined;
		let deleted = false;
		if (id) {
			const db = await getWorkspaceDb(this.env, {
				id: read(sockets[0]).organizationId,
				databaseBinding,
			});
			const rows = await db
				.select({
					restricted: organizationChannel.restricted,
					member: channelMember.memberId,
				})
				.from(organizationChannel)
				.leftJoin(
					channelMember,
					eq(channelMember.channelId, organizationChannel.id),
				)
				.where(eq(organizationChannel.id, id));
			deleted = !rows.length;
			if (rows[0]?.restricted)
				allowed = new Set(rows.flatMap((r) => (r.member ? [r.member] : [])));
		}
		for (const ws of sockets) {
			const viewer = read(ws);
			const revoked =
				deleted ||
				(allowed && !viewer.manager && !allowed.has(viewer.memberId));
			if (
				change.type === "workspace.changed" &&
				viewer.memberId === change.removedMember
			) {
				send(ws, { type: "workspace.removed" });
				this.disconnect(ws, 4003);
				continue;
			}
			if (
				change.type === "workspace.changed" &&
				viewer.memberId === change.roleChanged
			) {
				// Keep a call open if this member can still use its channel.
				// Workspace-only observers reconnect to refresh their manager flag.
				const access = viewer.channelId && (await townAccess(this.env, viewer));
				if (ws.readyState !== 1) continue;
				send(ws, { type: "workspace.changed" });
				if (access)
					save(ws, {
						...read(ws),
						manager: canManageWorkspace(access.membership.memberRole),
					});
				else this.disconnect(ws, 4003);
				continue;
			}
			if (
				viewer.expiresAt <= Date.now() ||
				(revoked && viewer.channelId === id)
			) {
				this.disconnect(ws, 4003);
				continue;
			}
			if (
				change.type === "feed.changed" &&
				(revoked || (viewer.channelId && viewer.channelId !== id))
			)
				continue;
			send(ws, { type: change.type });
		}
	}

	private watchers(id: ChannelId) {
		return this.ctx.getWebSockets(id).filter((ws) => ws.readyState === 1);
	}

	private recipient(channel: ChannelId, id: string) {
		let routes = this.routes.get(channel);
		if (!routes) {
			routes = new Map();
			for (const socket of this.watchers(channel)) {
				const state = read(socket);
				if (isParticipant(state)) routes.set(state.peer.id, socket);
			}
			this.routes.set(channel, routes);
		}
		return routes.get(id);
	}

	private roster(id: ChannelId, only?: Socket) {
		const sockets = this.watchers(id).map((ws) => ({ ws, state: read(ws) }));
		const active = sockets.map(({ state }) => state).filter(isParticipant);
		const peers = active.map(({ peer }) => peer);
		const postId = active[0]?.town.postId;
		for (const { ws, state } of sockets) {
			if (only && ws !== only) continue;
			if (!postId) {
				send(ws, {
					type: "town",
					postId: null,
					count: 0,
					self: null,
					peers: [],
				});
			} else if (isParticipant(state)) {
				send(ws, {
					type: "town",
					postId,
					count: peers.length,
					self: state.peer.id,
					peers,
				});
			} else {
				send(ws, {
					type: "town",
					postId,
					count: peers.length,
					self: null,
					peers: [],
				});
			}
		}
	}

	async webSocketMessage(ws: Socket, message: string | ArrayBuffer) {
		const viewer = read(ws);
		const channel = viewer.channelId;
		if (!channel || viewer.expiresAt <= Date.now())
			return this.disconnect(ws, 4003);
		if (typeof message !== "string" || message.length > signalLimit + 4096)
			return this.disconnect(ws, 1009);
		const data = decodeFrame(command, message);
		if (!data) return this.disconnect(ws, 1008);
		if (data.type === "leave") {
			this.leave(ws);
			return;
		}
		if (data.type === "join" || data.type === "start") {
			if (isParticipant(viewer) || "joining" in viewer) return;
			return this.join(ws, { ...viewer, channelId: channel }, data);
		}
		if (!isParticipant(viewer)) return;
		if (data.type === "mute" || data.type === "video") {
			const key = data.type === "mute" ? "muted" : data.source;
			const value = data.type === "mute" ? data.muted : data.enabled;
			if (viewer.peer[key] === value) return;
			viewer.peer[key] = value;
			save(ws, viewer);
			this.roster(channel);
		} else {
			const recipient = this.recipient(channel, data.to);
			if (!recipient || recipient === ws || recipient.readyState !== 1) return;
			const target = read(recipient);
			if (
				isParticipant(target) &&
				target.channelId === channel &&
				target.town.postId === viewer.town.postId &&
				target.peer.id === data.to &&
				target.expiresAt > Date.now()
			)
				send(recipient, {
					type: "signal",
					from: viewer.peer.id,
					signal: data.signal,
				});
		}
	}

	private async join(
		ws: Socket,
		viewer: Viewer & { channelId: ChannelId },
		data: Extract<Command, { type: "start" | "join" }>,
	) {
		const channel = viewer.channelId;
		const id = crypto.randomUUID();
		save(ws, { ...viewer, joining: id });
		const stillJoining = () => {
			if (ws.readyState !== 1) return false;
			const state = read(ws);
			return "joining" in state && state.joining === id;
		};
		const access = await townAccess(this.env, viewer).catch(() => null);
		if (!stillJoining()) return;
		if (!access) return this.disconnect(ws, 4003);
		const deny = (reason: string) => {
			save(ws, viewer);
			send(ws, { type: "denied", reason });
		};
		const servers = await townIceServers(this.env);
		if (!stillJoining()) return;
		const active = this.watchers(channel).map(read).filter(isParticipant);
		if (active.some((v) => v.memberId === viewer.memberId))
			return deny("You’re in this Town in another tab.");
		if (active.length >= callLimit) return deny("This Town is full.");
		let postId = active[0]?.town.postId;
		const { db, membership } = access;
		if (data.type === "join") {
			if (!postId || postId !== data.postId)
				return deny("This Town has ended.");
		} else {
			if (postId || this.starting.has(channel))
				return deny("A Town is already live. Join from its message.");
			this.starting.add(channel);
			try {
				// Only a successful, authorized start can create a Town message.
				const created = await insertPost(
					{
						db,
						workspace: membership,
						user: { id: membership.userId, name: viewer.name },
					},
					{ kind: "town", channelId: channel },
				);
				if (!created) return this.disconnect(ws, 4003);
				postId = postIdSchema.parse(created.id);
			} catch {
				return deny("Couldn’t post this Town. Try again.");
			} finally {
				this.starting.delete(channel);
			}
			if (!stillJoining()) {
				this.changed(channel, membership.databaseBinding);
				return;
			}
		}
		save(ws, {
			...viewer,
			town: { postId, databaseBinding: membership.databaseBinding },
			peer: {
				id,
				name: viewer.name,
				image: viewer.image,
				muted: false,
				camera: false,
				screen: false,
			},
		});
		this.routes.get(channel)?.set(id, ws);
		if (servers) send(ws, { type: "iceServers", servers });
		this.roster(channel);
		this.changed(channel, membership.databaseBinding);
		if ((await this.ctx.storage.getAlarm()) === null)
			await this.ctx.storage.setAlarm(Date.now() + 60_000);
	}

	async alarm() {
		const active = this.ctx.getWebSockets().flatMap((ws) => {
			const state = read(ws);
			return isParticipant(state) ? [{ ws, state }] : [];
		});
		if (!active.length) return;
		await this.ctx.storage.setAlarm(Date.now() + 60_000);
		const access = await townAccessBatch(
			this.env,
			active.map((row) => row.state),
		).catch(() => []);
		for (const [i, { ws, state }] of active.entries()) {
			if (access[i] || ws.readyState !== 1) continue;
			const current = read(ws);
			if (isParticipant(current) && current.peer.id === state.peer.id)
				this.disconnect(ws, 4003);
		}
	}

	private changed(channelId: ChannelId, databaseBinding: string) {
		this.ctx.waitUntil(
			this.broadcast({ type: "feed.changed", channelId }, databaseBinding),
		);
	}

	private leave(ws: Socket) {
		const state = read(ws);
		if (isParticipant(state)) {
			const { peer, town, ...viewer } = state;
			const routes = this.routes.get(viewer.channelId);
			routes?.delete(peer.id);
			if (routes?.size === 0) this.routes.delete(viewer.channelId);
			save(ws, viewer);
			this.roster(viewer.channelId);
			this.changed(viewer.channelId, town.databaseBinding);
		} else if ("joining" in state) {
			const { joining, ...viewer } = state;
			save(ws, viewer);
		}
	}

	private disconnect(ws: Socket, code: number) {
		this.leave(ws);
		ws.close(code);
	}

	webSocketClose(ws: Socket) {
		this.disconnect(ws, 1000);
	}

	webSocketError(ws: Socket) {
		this.disconnect(ws, 1011);
	}
}
