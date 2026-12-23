import type { WorkspaceId } from "@townsqr/contract/model";
import { townSnapshot } from "@townsqr/contract/realtime";
import { getEnv } from "#/core/env.ts";
import type { Change } from "#/modules/realtime/protocol.ts";
import type { WorkspaceContext } from "#/modules/workspaces/membership.ts";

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
