import { DurableObject } from "cloudflare:workers";
import type {
	DurableObjectState,
	WebSocket as Socket,
	Request as WorkerRequest,
} from "@cloudflare/workers-types";
import type { ErrorCode } from "@townsqr/contract/errors";
import type { Role } from "@townsqr/contract/model";
import type { Presence } from "@townsqr/contract/presence";
import type { AppEnv } from "#/core/env.ts";
import { appError, isAppError } from "#/core/errors.ts";
import { newChannelId } from "#/core/ids.ts";
import { getCoreDb } from "#/db/client.ts";
import {
	organizationChannel,
	type ScheduledTask,
	workspaceIdentity,
} from "#/db/schema/workspace.ts";
import { appendChange, type Recorded } from "#/engine/changes.ts";
import type { Outcome } from "#/engine/client.ts";
import { type OperationName, operation } from "#/engine/operations.ts";
import { nextTask, takeDue, wake } from "#/engine/schedule.ts";
import type { Caller, WorkspaceScope } from "#/engine/scope.ts";
import { openStorage, type WorkspaceDb } from "#/engine/storage.ts";
import { Room } from "#/modules/realtime/room.ts";

const minute = 60_000;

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
			wakeAgents: (ownerIds) => this.room.wakeAgents(ownerIds),
			stopAgents: (ownerId, runIds) => this.room.stopAgents(ownerId, runIds),
			showSteps: (ownerId, work) => this.room.showSteps(ownerId, work),
		};
	}

	private async schedule(task: ScheduledTask, at: number) {
		wake(this.db, task, at);
		const next = nextTask(this.db);
		const current = await this.ctx.storage.getAlarm();
		if (next !== null && (current === null || next < current))
			await this.ctx.storage.setAlarm(next);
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

	private readonly tasks: Record<ScheduledTask, () => Promise<void>> = {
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

	// The one alarm serves every timed task. It is set to the earliest of them
	// after each run.
	async alarm() {
		if (!this.organizationId()) return;
		for (const task of takeDue(this.db, Date.now()))
			try {
				await this.tasks[task]();
			} catch (error) {
				console.warn("Scheduled task failed", task, error);
			}
		const next = nextTask(this.db);
		if (next !== null) await this.ctx.storage.setAlarm(next);
	}
}
