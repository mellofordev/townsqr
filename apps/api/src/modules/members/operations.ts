import { channelMember } from "#/db/schema/workspace.ts";
import type { WorkspaceScope } from "#/engine/scope.ts";
import { assertCanManageWorkspace } from "#/modules/workspaces/permissions.ts";

export const memberOperations = {
	grants({ db, workspace }: WorkspaceScope) {
		assertCanManageWorkspace(workspace.memberRole);
		return db.select().from(channelMember).all();
	},
};
