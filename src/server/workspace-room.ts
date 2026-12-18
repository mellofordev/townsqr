import type {
	WebSocketRequestResponsePair as AutoResponse,
	DurableObjectState,
	WebSocketPair as Pair,
	WebSocket as Socket,
	Request as WorkerRequest,
	Response as WorkerResponse,
} from "@cloudflare/workers-types";
import { eq } from "drizzle-orm";
import { getWorkspaceDb } from "#/db/index.ts";
import { channelMember, organizationChannel } from "#/db/schema/workspace.ts";
import {
	command,
	huddleLimit,
	type Participant,
	type RoomEvent,
} from "#/lib/realtime.ts";
import { canJoin } from "#/server/authorization/huddle.ts";
import type { AppEnv } from "#/server/env.ts";
import type { Change, Viewer } from "#/server/realtime.ts";

declare const WebSocketPair: typeof Pair;
declare const WebSocketRequestResponsePair: typeof AutoResponse;
declare const Response: typeof WorkerResponse;

type Connection = Viewer & {
	peer?: Participant;
	joining?: string;
};

function read(ws: Socket): Connection {
	return ws.deserializeAttachment();
}

function send(ws: Socket, event: RoomEvent) {
	if (ws.readyState === 1) ws.send(JSON.stringify(event));
}

// One per workspace. Attachments, including the current call membership, survive
// hibernation. Chat history and permissions always come from D1.
export class WorkspaceRoom {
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
		if (path === "/change" && request.method === "POST") {
			const { change, databaseBinding } = await request.json<{
				change: Change;
				databaseBinding: string;
			}>();
			await this.broadcast(change, databaseBinding);
			return new Response(null, { status: 204 });
		}
		const header = request.headers.get("X-Viewer");
		if (
			path !== "/connect" ||
			!header ||
			request.headers.get("Upgrade") !== "websocket"
		)
			return new Response(null, { status: 400 });
		const viewer: Viewer = JSON.parse(decodeURIComponent(header));
		if (viewer.channelId && !(await canJoin(this.env, viewer)))
			return new Response(null, { status: 404 });

		const { 0: client, 1: ws } = new WebSocketPair();
		this.ctx.acceptWebSocket(ws, viewer.channelId ? [viewer.channelId] : []);
		ws.serializeAttachment(viewer);
		if (viewer.channelId) this.roster(viewer.channelId, ws);
		return new Response(null, { status: 101, webSocket: client });
	}

	private async broadcast(change: Change, databaseBinding: string) {
		const sockets = this.ctx.getWebSockets();
		if (!sockets.length) return;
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

	private watchers(id: string) {
		return this.ctx.getWebSockets(id).filter((ws) => ws.readyState === 1);
	}

	private roster(id: string, only?: Socket) {
		const sockets = this.watchers(id);
		const peers = sockets.flatMap((ws) => read(ws).peer ?? []);
		for (const ws of only ? [only] : sockets) {
			const self = read(ws).peer?.id ?? null;
			send(ws, {
				type: "huddle",
				self,
				count: peers.length,
				peers: self ? peers : [],
			});
		}
	}

	async webSocketMessage(ws: Socket, message: string | ArrayBuffer) {
		const viewer = read(ws);
		const channel = viewer.channelId;
		if (!channel || viewer.expiresAt <= Date.now())
			return this.disconnect(ws, 4003);
		if (typeof message !== "string" || message.length > 20_000)
			return this.disconnect(ws, 1009);
		let input: unknown;
		try {
			input = JSON.parse(message);
		} catch {
			return this.disconnect(ws, 1008);
		}
		const result = command.safeParse(input);
		if (!result.success) return this.disconnect(ws, 1008);
		const data = result.data;
		if (data.type === "leave") {
			this.leave(ws);
			return;
		}
		if (data.type === "join") {
			if (viewer.peer || viewer.joining) return;
			const id = crypto.randomUUID();
			ws.serializeAttachment({ ...viewer, joining: id });
			const authorized = await canJoin(this.env, viewer).catch(() => false);
			if (ws.readyState !== 1 || read(ws).joining !== id) return;
			ws.serializeAttachment(viewer);
			if (!authorized) return this.disconnect(ws, 4003);
			const active = this.watchers(channel)
				.map(read)
				.filter((v) => v.peer);
			if (active.some((v) => v.memberId === viewer.memberId))
				return send(ws, {
					type: "denied",
					reason: "You’re in this huddle in another tab.",
				});
			if (active.length >= huddleLimit)
				return send(ws, { type: "denied", reason: "This huddle is full." });
			ws.serializeAttachment({
				...viewer,
				peer: { id, name: viewer.name, muted: false },
			});
			this.roster(channel);
			if ((await this.ctx.storage.getAlarm()) === null)
				await this.ctx.storage.setAlarm(Date.now() + 60_000);
			return;
		}
		if (!viewer.peer) return;
		if (data.type === "mute") {
			if (viewer.peer.muted === data.muted) return;
			viewer.peer.muted = data.muted;
			ws.serializeAttachment(viewer);
			this.roster(channel);
		} else {
			const recipient = this.watchers(channel).find(
				(other) => read(other).peer?.id === data.to,
			);
			if (recipient && recipient !== ws)
				send(recipient, {
					type: "signal",
					from: viewer.peer.id,
					signal: data.signal,
				});
		}
	}

	async alarm() {
		const active = this.ctx.getWebSockets().filter((ws) => read(ws).peer);
		if (!active.length) return;
		await this.ctx.storage.setAlarm(Date.now() + 60_000);
		for (const ws of active) {
			if (!(await canJoin(this.env, read(ws)).catch(() => false)))
				this.disconnect(ws, 4003);
		}
	}

	private leave(ws: Socket) {
		const { peer, joining, ...viewer } = read(ws);
		ws.serializeAttachment(viewer);
		if (peer && viewer.channelId) this.roster(viewer.channelId);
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
