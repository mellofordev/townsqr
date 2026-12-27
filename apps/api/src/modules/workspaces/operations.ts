import { asc } from "drizzle-orm";
import { organizationChannel } from "#/db/schema/workspace.ts";
import type { WorkspaceScope } from "#/engine/scope.ts";
import { visibleChannel } from "#/modules/workspaces/permissions.ts";

export const workspaceOperations = {
	channels({ db, workspace }: WorkspaceScope) {
		return db
			.select({
				id: organizationChannel.id,
				name: organizationChannel.name,
				slug: organizationChannel.slug,
				restricted: organizationChannel.restricted,
				icon: organizationChannel.icon,
			})
			.from(organizationChannel)
			.where(visibleChannel(workspace))
			.orderBy(asc(organizationChannel.name))
			.all();
	},
};
