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
	type PostId,
	postId as postIdSchema,
	type Role,
} from "@townsqr/contract/model";
import {
	noPresence,
	type Presence,
	type PresenceSnapshot,
} from "@townsqr/contract/presence";
import {
	type Command,
	callLimit,
	command,
	decodeFrame,
	signalLimit,
	type TownSnapshot,
} from "@townsqr/contract/realtime";
import {
	type ServerEvent,
	type SyncCommand,
	syncCommand,
} from "@townsqr/contract/sync";
import type { AppEnv } from "#/core/env.ts";
import { getCoreDb } from "#/db/client.ts";
import {
	type ChannelAccess,
	changesSince,
	channelAccess,
	latestSeq,
	present,
	type Recorded,
	visibleTo,
} from "#/engine/changes.ts";
import type { SessionSteps } from "#/engine/scope.ts";
import type { WorkspaceDb } from "#/engine/storage.ts";
import { ownedAgents } from "#/modules/agents/profile.ts";
import { createdPost, insertPost } from "#/modules/posts/write.ts";
import {
	type Connection,
	connection,
	type Viewer,
	viewer as viewerSchema,
} from "#/modules/realtime/protocol.ts";
import { townAccess, townAccessBatch } from "#/modules/realtime/town-access.ts";
import { endedTown, joinedTown } from "#/modules/realtime/town-session.ts";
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

function isWatcher(state: Connection) {
	return "watching" in state;
}

function isRunner(state: Connection) {
	return "agents" in state;
}

function send(ws: Socket, event: ServerEvent) {
	if (ws.readyState === 1) ws.send(JSON.stringify(event));
}

// The workspace's sockets. Attachments, including the current call membership,
// survive hibernation. Chat history and permissions come from the workspace's own tables.
export class Room {
	// Rebuild lazily from socket attachments after hibernation. A join burst
	// generates offers, answers and ICE for every pair in the channel.
	private readonly routes = new Map<ChannelId, Map<string, Socket>>();

	constructor(
		private ctx: DurableObjectState,
		private env: AppEnv,
		private db: WorkspaceDb,
		private record: (change: Recorded) => void,
		private watchAccess: () => Promise<void>,
	) {
		ctx.setWebSocketAutoResponse(
			new WebSocketRequestResponsePair("ping", "pong"),
		);
	}

	// The feed only uses counts for posts it has already read through the
	// viewer's visibility filter.
	towns() {
		const counts: TownSnapshot = {};
		for (const ws of this.ctx.getWebSockets()) {
			const state = read(ws);
			if (!isParticipant(state) || ws.readyState !== 1) continue;
			const id = state.town.postId;
			counts[id] = (counts[id] ?? 0) + 1;
		}
		return counts;
	}

	async connect(request: WorkerRequest) {
		const header = request.headers.get("X-Viewer");
		if (
			new URL(request.url).pathname !== "/connect" ||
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
		if (viewer.channelId && !(await townAccess(this.env, this.db, viewer)))
			return new Response(null, { status: 404 });

		const { 0: client, 1: ws } = new WebSocketPair();
		this.ctx.acceptWebSocket(ws, viewer.channelId ? [viewer.channelId] : []);
		save(ws, viewer);
		if (viewer.channelId) this.roster(viewer.channelId, ws);
		return new Response(null, { status: 101, webSocket: client });
	}

	// Runs synchronously after each committed change, so every socket
	// receives changes in log order.
	deliver(seq: number, change: Recorded) {
		const sockets = this.ctx.getWebSockets();
		if (!sockets[0]) return;
		const canRead = channelAccess(this.db);
		let towns: TownSnapshot | undefined;
		const snapshot = () => {
			towns ??= this.towns();
			return towns;
		};
		const reset =
			change.kind === "workspace.changed" ? change.channelId : undefined;
		if (change.kind === "workspace.changed" && !reset) this.refreshRunners();
		for (const ws of sockets) {
			const state = read(ws);
			if (state.expiresAt <= Date.now()) {
				this.disconnect(ws, 4003);
				continue;
			}
			if (reset && !this.keepAccess(ws, state, reset, canRead)) continue;
			if (!isWatcher(state) || !visibleTo(state, change, canRead)) continue;
			send(ws, {
				type: "change",
				seq,
				change: present(change, state, snapshot),
			});
		}
	}

	// Closes a call and stops a watch the member can no longer read.
	private keepAccess(
		ws: Socket,
		state: Connection,
		channelId: ChannelId,
		canRead: ChannelAccess,
	) {
		if (canRead(state, channelId)) return true;
		if (state.channelId === channelId) {
			this.disconnect(ws, 4003);
			return false;
		}
		if (isWatcher(state) && state.watching === channelId) {
			save(ws, { ...state, watching: null });
			this.idle(ws, channelId);
		}
		return true;
	}

	private presence(leaving?: Socket) {
		const members: PresenceSnapshot = {};
		for (const ws of this.ctx.getWebSockets()) {
			if (ws === leaving || ws.readyState !== 1) continue;
			const state = read(ws);
			if (isRunner(state))
				for (const id of state.agents) members[id] = noPresence;
			else members[state.memberId] = state.presence;
		}
		return members;
	}

	private sharePresence(only?: Socket, leaving?: Socket) {
		const event = {
			type: "presence",
			members: this.presence(leaving),
		} as const;
		if (only) return send(only, event);
		for (const socket of this.ctx.getWebSockets())
			if (socket !== leaving && isWatcher(read(socket))) send(socket, event);
	}

	private connectedElsewhere(memberId: string, socket: Socket) {
		return this.ctx.getWebSockets().some((other) => {
			if (other === socket || other.readyState !== 1) return false;
			const state = read(other);
			return state.memberId === memberId && !isRunner(state);
		});
	}

	private runners() {
		return this.ctx.getWebSockets().flatMap((ws) => {
			const state = read(ws);
			return ws.readyState === 1 && isRunner(state) ? [{ ws, state }] : [];
		});
	}

	wakeAgents(ownerIds: readonly string[]) {
		for (const { ws, state } of this.runners())
			if (ownerIds.includes(state.memberId) && state.expiresAt > Date.now())
				send(ws, { type: "agents.called" });
	}

	stopAgents(ownerId: string, runIds: string[]) {
		for (const { ws, state } of this.runners())
			if (state.memberId === ownerId)
				send(ws, { type: "agents.stopped", runIds });
	}

	showSteps(ownerId: string, work: SessionSteps) {
		for (const ws of this.ctx.getWebSockets()) {
			const state = read(ws);
			if (isWatcher(state) && state.sessions && state.memberId === ownerId)
				send(ws, { type: "session.steps", ...work });
		}
	}

	private refreshRunners() {
		const sockets = this.runners().map(({ ws }) => ws);
		if (sockets.length)
			this.assignAgents(sockets).catch((error) =>
				console.warn("Agents could not be refreshed", error),
			);
	}

	// Which agents a computer runs comes from the core database, never from
	// the computer itself.
	private async assignAgents(sockets: readonly Socket[]) {
		const owners = sockets.map((ws) => read(ws).memberId);
		const rows = await ownedAgents(getCoreDb(this.env), owners);
		let changed = false;
		for (const ws of sockets) {
			if (ws.readyState !== 1) continue;
			const state = read(ws);
			if (isWatcher(state) || state.channelId) continue;
			const agents = rows
				.filter((row) => row.ownerId === state.memberId)
				.map((row) => row.agentId);
			const before = isRunner(state) ? state.agents.join() : "";
			save(ws, { ...state, channelId: null, agents });
			if (agents.join() === before) continue;
			changed = true;
			send(ws, { type: "agents.called" });
		}
		if (changed) this.sharePresence();
	}

	presenceChanged(memberId: string, presence: Presence) {
		let found = false;
		for (const ws of this.ctx.getWebSockets()) {
			const state = read(ws);
			if (state.memberId !== memberId) continue;
			save(ws, { ...state, presence });
			found = true;
		}
		if (found) this.sharePresence();
	}

	closeAll() {
		for (const ws of this.ctx.getWebSockets()) {
			send(ws, { type: "workspace.removed" });
			this.disconnect(ws, 4003);
		}
	}

	async memberChanged(memberId: string, role: Role | null) {
		for (const ws of this.ctx.getWebSockets()) {
			const state = read(ws);
			if (state.memberId !== memberId) continue;
			if (role === null) {
				send(ws, { type: "workspace.removed" });
				this.disconnect(ws, 4003);
				continue;
			}
			// Keep a call open if this member can still use its channel.
			if (state.channelId) {
				const access = await townAccess(this.env, this.db, {
					...state,
					channelId: state.channelId,
				});
				if (ws.readyState !== 1) continue;
				if (!access) {
					this.disconnect(ws, 4003);
					continue;
				}
			}
			const current = { ...read(ws), manager: canManageWorkspace(role) };
			save(ws, current);
			if (isWatcher(current) && current.watching)
				this.keepAccess(ws, current, current.watching, channelAccess(this.db));
		}
	}

	private sync(
		ws: Socket,
		viewer: Connection,
		data: Exclude<SyncCommand, { type: "run-agents" }>,
	) {
		if (isRunner(viewer)) return;
		if (data.type === "subscribe" && !isWatcher(viewer)) return;
		const canRead = channelAccess(this.db);
		const watching =
			data.channelId && canRead(viewer, data.channelId) ? data.channelId : null;
		const sessions =
			data.type === "hello"
				? data.sessions
				: isWatcher(viewer) && viewer.sessions;
		const state = { ...viewer, channelId: null, watching, sessions };
		save(ws, state as Connection);
		if (data.type === "hello") {
			const log = changesSince(this.db, data.since);
			const seq = latestSeq(this.db);
			if (!log) send(ws, { type: "reset", seq });
			else {
				let towns: TownSnapshot | undefined;
				const snapshot = () => {
					towns ??= this.towns();
					return towns;
				};
				send(ws, {
					type: "changes",
					seq,
					changes: log
						.filter(({ change }) => visibleTo(state, change, canRead))
						.map(({ seq, change }) => ({
							seq,
							change: present(change, viewer, snapshot),
						})),
				});
			}
		}
		if (watching) this.roster(watching, ws);
		else if (data.channelId) this.idle(ws, data.channelId);
		if (data.type === "hello")
			this.sharePresence(
				this.connectedElsewhere(viewer.memberId, ws) ? ws : undefined,
			);
	}

	private watchers(id: ChannelId) {
		return this.ctx.getWebSockets().filter((ws) => {
			if (ws.readyState !== 1) return false;
			const state = read(ws);
			return (
				state.channelId === id || (isWatcher(state) && state.watching === id)
			);
		});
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
				this.idle(ws, id);
			} else if (isParticipant(state)) {
				send(ws, {
					type: "town",
					channelId: id,
					postId,
					count: peers.length,
					self: state.peer.id,
					peers,
				});
			} else {
				send(ws, {
					type: "town",
					channelId: id,
					postId,
					count: peers.length,
					self: null,
					peers: [],
				});
			}
		}
	}

	private idle(ws: Socket, channelId: ChannelId) {
		send(ws, {
			type: "town",
			channelId,
			postId: null,
			count: 0,
			self: null,
			peers: [],
		});
	}

	async webSocketMessage(ws: Socket, message: string | ArrayBuffer) {
		const viewer = read(ws);
		if (viewer.expiresAt <= Date.now()) return this.disconnect(ws, 4003);
		if (typeof message !== "string" || message.length > signalLimit + 4096)
			return this.disconnect(ws, 1009);
		const channel = viewer.channelId;
		if (!channel) {
			const data = decodeFrame(syncCommand, message);
			if (!data) return this.disconnect(ws, 1008);
			if (data.type === "run-agents") return this.assignAgents([ws]);
			return this.sync(ws, viewer, data);
		}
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
		const access = await townAccess(this.env, this.db, viewer).catch(
			() => null,
		);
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
		const { membership } = access;
		if (data.type === "join") {
			if (!postId || postId !== data.postId)
				return deny("This Town has ended.");
		} else {
			if (postId) return deny("A Town is already live. Join from its message.");
			// The insert is synchronous, so no competing start can run between
			// the check above and this write.
			try {
				const created = insertPost(
					{
						db: this.db,
						workspace: membership,
						user: { id: membership.userId, name: viewer.name },
					},
					{ kind: "town", channelId: channel },
				);
				if (!created) return this.disconnect(ws, 4003);
				postId = postIdSchema.parse(created.id);
			} catch {
				return deny("Couldn’t post this Town. Try again.");
			}
		}
		save(ws, {
			...viewer,
			town: { postId },
			peer: {
				id,
				memberId: viewer.memberId,
				name: viewer.name,
				image: viewer.image,
				muted: false,
				camera: false,
				screen: false,
			},
		});
		joinedTown(this.db, postId, {
			memberId: viewer.memberId,
			name: viewer.name,
			...(viewer.image && { image: viewer.image }),
		});
		this.routes.get(channel)?.set(id, ws);
		if (servers) send(ws, { type: "iceServers", servers });
		this.roster(channel);
		if (data.type === "start")
			this.record({
				kind: "post.created",
				post: createdPost(this.db, postId, {
					memberId: viewer.memberId,
					image: viewer.image,
				}),
			});
		else this.townChanged(channel, postId);
		await this.watchAccess();
	}

	private participants() {
		return this.ctx.getWebSockets().flatMap((ws) => {
			const state = read(ws);
			return isParticipant(state) ? [{ ws, state }] : [];
		});
	}

	inTown(postId: PostId) {
		return this.participants()
			.filter(
				({ ws, state }) => ws.readyState === 1 && state.town.postId === postId,
			)
			.map(({ state }) => state.memberId);
	}

	inCall() {
		return this.participants().length > 0;
	}

	async checkAccess() {
		const active = this.participants();
		if (!active.length) return;
		const access = await townAccessBatch(
			this.env,
			this.db,
			active.map((row) => row.state),
		).catch(() => []);
		for (const [i, { ws, state }] of active.entries()) {
			if (access[i] || ws.readyState !== 1) continue;
			const current = read(ws);
			if (isParticipant(current) && current.peer.id === state.peer.id)
				this.disconnect(ws, 4003);
		}
	}

	private townChanged(channelId: ChannelId, postId: PostId) {
		const count = this.towns()[postId] ?? 0;
		const summary = count ? undefined : endedTown(this.db, postId);
		this.record({
			kind: "town.changed",
			postId,
			channelId,
			count,
			...(summary && { summary }),
		});
	}

	private leave(ws: Socket) {
		const state = read(ws);
		if (isParticipant(state)) {
			const { peer, town: _, ...viewer } = state;
			const routes = this.routes.get(viewer.channelId);
			routes?.delete(peer.id);
			if (routes?.size === 0) this.routes.delete(viewer.channelId);
			save(ws, viewer);
			this.roster(viewer.channelId);
			this.townChanged(viewer.channelId, state.town.postId);
		} else if ("joining" in state) {
			const { joining, ...viewer } = state;
			save(ws, viewer);
		}
	}

	private disconnect(ws: Socket, code: number) {
		this.leave(ws);
		const state = read(ws);
		ws.close(code);
		if (isRunner(state)) {
			if (state.agents.length) this.sharePresence(undefined, ws);
			return;
		}
		const { memberId } = state;
		if (!this.connectedElsewhere(memberId, ws))
			this.sharePresence(undefined, ws);
	}

	webSocketClose(ws: Socket) {
		this.disconnect(ws, 1000);
	}

	webSocketError(ws: Socket) {
		this.disconnect(ws, 1011);
	}
}
