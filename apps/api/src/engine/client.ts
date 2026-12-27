import type { ErrorCode } from "@townsqr/contract/errors";
import type { Role, WorkspaceId } from "@townsqr/contract/model";
import type { Presence } from "@townsqr/contract/presence";
import { type RequestContext, requireSession } from "#/core/context.ts";
import type { AppEnv } from "#/core/env.ts";
import { appError } from "#/core/errors.ts";
import type { Workspace } from "#/engine/object.ts";
import type {
	OperationInput,
	OperationName,
	OperationOutput,
} from "#/engine/operations.ts";
import type { Caller } from "#/engine/scope.ts";
import {
	requireWorkspace,
	type WorkspaceContext,
} from "#/modules/workspaces/membership.ts";

// Errors cross the RPC boundary as data, so clients keep their codes.
export type Outcome =
	| { ok: true; value: unknown }
	| { ok: false; error: { code: ErrorCode; status: number; message: string } };

export type WorkspaceStub = Pick<
	Workspace,
	| "execute"
	| "initialize"
	| "workspaceChanged"
	| "memberChanged"
	| "presenceChanged"
	| "ingest"
	| "destroy"
> & { fetch(request: Request): Promise<Response> };

export function workspaceStub(env: AppEnv, id: string) {
	if (!env.WORKSPACES)
		throw appError("WORKSPACE_UNAVAILABLE", 503, "Workspaces are unavailable.");
	return env.WORKSPACES.getByName(id) as unknown as WorkspaceStub;
}

export function callWorkspace(env: AppEnv, caller: Caller) {
	const stub = workspaceStub(env, caller.workspace.id);
	return {
		...caller,
		async run<N extends OperationName>(
			name: N,
			input: OperationInput<N>,
		): Promise<OperationOutput<N>> {
			const outcome = await stub.execute(caller, name, input);
			if (outcome.ok) return outcome.value as OperationOutput<N>;
			const { code, status, message } = outcome.error;
			throw appError(code, status, message);
		},
	};
}

export function callerFor(
	ctx: RequestContext,
	workspace: WorkspaceContext,
): Caller {
	const { id, name, email, image } = requireSession(ctx).user;
	return { workspace, user: { id, name, email, image: image ?? null } };
}

export async function openWorkspace(ctx: RequestContext, id: WorkspaceId) {
	const workspace = await requireWorkspace(ctx, { id });
	return callWorkspace(ctx.env, callerFor(ctx, workspace));
}

export async function runInWorkspace<N extends OperationName>(
	ctx: RequestContext,
	name: N,
	input: OperationInput<N> & { organizationId: WorkspaceId },
) {
	const { run } = await openWorkspace(ctx, input.organizationId);
	return run(name, input);
}

// For changes committed in core, such as a rename. A failed notification
// never fails the write that caused it.
async function tell(run: () => Promise<void>) {
	try {
		await run();
	} catch (error) {
		console.warn("Realtime notification failed", error);
	}
}

export function workspaceChanged(env: AppEnv, id: string) {
	return tell(() => workspaceStub(env, id).workspaceChanged());
}

// A null role means the member was removed.
export function memberChanged(
	env: AppEnv,
	id: string,
	memberId: string,
	role: Role | null,
) {
	return tell(() => workspaceStub(env, id).memberChanged(memberId, role));
}

export function presenceChanged(
	env: AppEnv,
	id: string,
	memberId: string,
	presence: Presence,
) {
	return tell(() => workspaceStub(env, id).presenceChanged(memberId, presence));
}
