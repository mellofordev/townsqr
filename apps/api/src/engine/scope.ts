import type { PostId } from "@townsqr/contract/model";
import type { NodeId } from "@townsqr/contract/ontology";
import type { TownSnapshot } from "@townsqr/contract/realtime";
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
};

// Built by the Worker from the session and the core membership row. The
// workspace object trusts it because only the Worker holds the binding.
export type Caller = { workspace: WorkspaceContext; user: CallerUser };

export type WorkspaceScope = Caller & {
	db: WorkspaceDb;
	core: CoreDatabase;
	env: AppEnv;
	// Call right after the write it describes, with no await in between.
	record(change: Recorded): void;
	towns(): TownSnapshot;
	inTown(postId: PostId): string[];
	index(nodeIds: readonly NodeId[]): Promise<void>;
};
