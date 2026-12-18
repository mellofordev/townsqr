import { z } from "zod";
import type { getWorkspaceSummary } from "#/functions/workspace.ts";
import { channelTarget, workspaceTarget } from "#/types/model.ts";

export type Workspace = NonNullable<
	Awaited<ReturnType<typeof getWorkspaceSummary>>
>;
export type Channel = Workspace["channels"][number];
export type WorkspaceView = { workspace: Workspace; channel: Channel | null };

export const workspaceName = z.string().trim().min(2).max(80);
export const channelName = z
	.string()
	.trim()
	.min(2)
	.max(40)
	.regex(/[a-z0-9]/i)
	.transform((name) => name.replace(/\s+/g, " "));
export const newWorkspace = z.object({ name: workspaceName });
export const newChannel = workspaceTarget
	.extend({ name: channelName })
	.transform(({ organizationId, name }) => ({
		organizationId,
		name,
		slug: name
			.toLowerCase()
			.replace(/[^a-z0-9]+/g, "-")
			.replace(/^-|-$/g, ""),
	}));

export const workspaceRename = workspaceTarget.extend({ name: workspaceName });
export const channelRename = newChannel.and(channelTarget);
