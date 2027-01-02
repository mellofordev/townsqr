import type { AgentKind } from "@townsqr/contract/agents";
import type { PostId } from "@townsqr/contract/model";
import type { TownSnapshot } from "@townsqr/contract/realtime";
import type { RunStep } from "@townsqr/contract/sessions";
import type { AppEnv } from "#/core/env.ts";
import type { CoreDatabase } from "#/db/client.ts";
import type { Recorded } from "#/engine/changes.ts";
import type { WorkspaceDb } from "#/engine/storage.ts";
import type { WorkspaceContext } from "#/modules/workspaces/membership.ts";

export type CallerUser = {
	id: string;
	name: string;
	email: string;
	image?: string | null;
	agent?: AgentKind;
};

// Built by the Worker from the session and the core membership row. The
// workspace object trusts it because only the Worker holds the binding.
export type Caller = { workspace: WorkspaceContext; user: CallerUser };

export type SessionSteps = {
	sessionId: string;
	runId: string;
	from: number;
	steps: RunStep[];
};

export type WorkspaceScope = Caller & {
	db: WorkspaceDb;
	core: CoreDatabase;
	env: AppEnv;
	// Call right after the write it describes, with no await in between.
	record(change: Recorded): void;
	towns(): TownSnapshot;
	inTown(postId: PostId): string[];
	// Tells the computers that run these members' agents to look for work.
	wakeAgents(ownerIds: readonly string[]): void;
	// Tells one person's computers to end these runs now.
	stopAgents(ownerId: string, runIds: string[]): void;
	// Live only. Whoever connects later reads the steps from the session.
	showSteps(ownerId: string, work: SessionSteps): void;
};
