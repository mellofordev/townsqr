import type { getChannelAccess } from "#/functions/channel-access.ts";
import type { getWorkspaceAccess } from "#/functions/workspace-admin.ts";

export type ChannelAccessData = Awaited<ReturnType<typeof getChannelAccess>>;
export type WorkspaceAccessData = Awaited<
	ReturnType<typeof getWorkspaceAccess>
>;
export type WorkspaceMember = WorkspaceAccessData["members"][number];
