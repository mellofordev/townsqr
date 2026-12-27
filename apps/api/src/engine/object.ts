import { DurableObject } from "cloudflare:workers";
import type {
	DurableObjectState,
	WebSocket as Socket,
	Request as WorkerRequest,
} from "@cloudflare/workers-types";
import type { ErrorCode } from "@townsqr/contract/errors";
import type { Role } from "@townsqr/contract/model";
import type { NodeId } from "@townsqr/contract/ontology";
import type { Presence } from "@townsqr/contract/presence";
import type { AppEnv } from "#/core/env.ts";
import { appError, isAppError } from "#/core/errors.ts";
import { newChannelId } from "#/core/ids.ts";
import { getCoreDb } from "#/db/client.ts";
import {
	nodeChunk,
	organizationChannel,
	type ScheduledTask,
	workspaceIdentity,
} from "#/db/schema/workspace.ts";
import { appendChange, type Recorded } from "#/engine/changes.ts";
import type { Outcome } from "#/engine/client.ts";
import { type OperationName, operation } from "#/engine/operations.ts";
import { drain, type Effect, enqueue, nextEffect } from "#/engine/outbox.ts";
import { nextTask, takeDue, wake } from "#/engine/schedule.ts";
import type { Caller, WorkspaceScope } from "#/engine/scope.ts";
import { openStorage, type WorkspaceDb } from "#/engine/storage.ts";
import { consolidateWorkspace } from "#/modules/ontology/consolidate.ts";
import { ingest } from "#/modules/ontology/ingest.ts";
import { vectorStore } from "#/modules/ontology/models.ts";
import { Room } from "#/modules/realtime/room.ts";

const minute = 60_000;
const hour = 60 * minute;
const day = 24 * hour;

// One object per workspace, named by its ID. It owns the workspace's tables
// and its sockets, so every write and its live update happen in one place.
export class Workspace extends DurableObject<AppEnv> {
	private readonly db: WorkspaceDb;
	private readonly room: Room;
	private identity: string | null | undefined;
	private destroyed = false;
	private readonly pending: [number, Recorded][] = [];
	private delivering = false;

	constructor(ctx: DurableObjectState, env: AppEnv) {
		super(ctx, env);
		this.db = openStorage(ctx.storage);
		this.room = new Room(
			ctx,
			env,
			this.db,
			(change) => this.record(change),
			() => this.schedule("town", Date.now() + minute),
		);
	}

	// A delivery can close sockets, which records Town changes of its own.
	// Those wait their turn so every socket sees the log in order.
	private record(change: Recorded) {
		this.pending.push([appendChange(this.db, change), change]);
		if (this.delivering) return;
		this.delivering = true;
		try {
			for (let next = this.pending.shift(); next; next = this.pending.shift())
				this.room.deliver(...next);
		} finally {
			this.delivering = false;
		}
	}

	private organizationId() {
		if (this.destroyed) return null;
		this.identity ??=
			this.db.select().from(workspaceIdentity).get()?.organizationId ?? null;
		return this.identity;
	}

	async initialize(organizationId: string, ownerUserId: string) {
		const current = this.organizationId();
		if (this.destroyed || (current && current !== organizationId))
			throw new Error("This workspace object belongs to another workspace.");
		if (current) return;
		this.db.transaction(() => {
			this.db.insert(workspaceIdentity).values({ organizationId }).run();
			this.db
				.insert(organizationChannel)
				.values({
					id: newChannelId(),
					organizationId,
					name: "general",
					slug: "general",
					createdByUserId: ownerUserId,
				})
				.run();
		});
		this.identity = organizationId;
	}

	async execute(
		caller: Caller,
		name: OperationName,
		input: unknown,
	): Promise<Outcome> {
		try {
			const run = operation(name);
			if (!run) throw appError("BAD_REQUEST", 400, "Unknown operation.");
			if (this.organizationId() !== caller.workspace.id)
				throw appError(
					"WORKSPACE_UNAVAILABLE",
					503,
					"Workspace is unavailable.",
				);
			return { ok: true, value: await run(this.scope(caller), input as never) };
		} catch (error) {
			if (!isAppError(error)) throw error;
			return {
				ok: false,
				error: {
					code: error.code as ErrorCode,
					status: error.status,
					message: error.message,
				},
			};
		}
	}

	private scope(caller: Caller): WorkspaceScope {
		return {
			...caller,
			db: this.db,
			core: getCoreDb(this.env),
			env: this.env,
			record: (change) => this.record(change),
			towns: () => this.room.towns(),
			inTown: (postId) => this.room.inTown(postId),
			index: (nodeIds) => this.index(nodeIds),
		};
	}

	private index(nodeIds: readonly NodeId[]) {
		if (!this.organizationId() || !nodeIds.length) return Promise.resolve();
		enqueue(this.db, { kind: "ingest", nodeIds: [...nodeIds] });
		return this.schedule("consolidate", Date.now() + hour);
	}

	private async schedule(task: ScheduledTask, at: number) {
		wake(this.db, task, at);
		const next = this.nextAlarm();
		const current = await this.ctx.storage.getAlarm();
		if (next !== null && (current === null || next < current))
			await this.ctx.storage.setAlarm(next);
	}

	private nextAlarm() {
		const times = [nextTask(this.db), nextEffect(this.db)].filter(
			(at) => at !== null,
		);
		return times.length ? Math.min(...times) : null;
	}

	private async deliver(effects: Effect[]) {
		const organizationId = this.organizationId();
		if (!organizationId) return;
		const queue = this.env.KNOWLEDGE_QUEUE;
		if (queue)
			await queue.sendBatch(
				effects.map(({ nodeIds }) => ({ body: { organizationId, nodeIds } })),
			);
		else
			await this.analyze(organizationId, [
				...new Set(effects.flatMap((effect) => effect.nodeIds)),
			]);
	}

	private async analyze(organizationId: string, nodeIds: readonly NodeId[]) {
		await ingest(this.env, this.db, organizationId, nodeIds);
		if (this.organizationId()) this.record({ kind: "ontology.changed" });
	}

	async workspaceChanged() {
		if (this.organizationId()) this.record({ kind: "workspace.changed" });
	}

	async memberChanged(memberId: string, role: Role | null) {
		if (!this.organizationId()) return;
		await this.room.memberChanged(memberId, role);
		this.record({ kind: "workspace.changed" });
	}

	async presenceChanged(memberId: string, presence: Presence) {
		if (this.organizationId()) this.room.presenceChanged(memberId, presence);
	}

	async ingest(nodeIds: readonly NodeId[]) {
		const organizationId = this.organizationId();
		if (organizationId && nodeIds.length)
			await this.analyze(organizationId, nodeIds);
	}

	private readonly tasks: Record<ScheduledTask, () => Promise<void>> = {
		consolidate: async () => {
			const organizationId = this.organizationId();
			if (!organizationId) return;
			wake(this.db, "consolidate", Date.now() + day);
			await consolidateWorkspace({
				env: this.env,
				db: this.db,
				organizationId,
				index: (nodeIds) => this.index(nodeIds),
			});
		},
		town: async () => {
			if (!this.room.inCall()) return;
			wake(this.db, "town", Date.now() + minute);
			await this.room.checkAccess();
		},
	};

	// The core rows are already gone, so nobody can reach this workspace again.
	async destroy() {
		const organizationId = this.organizationId();
		if (!organizationId) return;
		this.room.closeAll();
		const vectors = this.db
			.select({ id: nodeChunk.vectorId })
			.from(nodeChunk)
			.all();
		try {
			await vectorStore(this.env)?.remove(vectors.map((row) => row.id));
		} catch (error) {
			console.warn("Vector cleanup failed", organizationId, error);
		}
		this.destroyed = true;
		await this.ctx.storage.deleteAlarm();
		await this.ctx.storage.deleteAll();
	}

	fetch(request: WorkerRequest) {
		return this.room.connect(request);
	}

	webSocketMessage(ws: Socket, message: string | ArrayBuffer) {
		return this.room.webSocketMessage(ws, message);
	}

	webSocketClose(ws: Socket) {
		this.room.webSocketClose(ws);
	}

	webSocketError(ws: Socket) {
		this.room.webSocketError(ws);
	}

	// The one alarm serves every timed task and the outbox. It is set to the
	// earliest of them after each run.
	async alarm() {
		if (!this.organizationId()) return;
		for (const task of takeDue(this.db, Date.now()))
			try {
				await this.tasks[task]();
			} catch (error) {
				console.warn("Scheduled task failed", task, error);
			}
		await drain(this.db, (effects) => this.deliver(effects));
		const next = this.nextAlarm();
		if (next !== null) await this.ctx.storage.setAlarm(next);
	}
}
