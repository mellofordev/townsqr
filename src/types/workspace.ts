import type { getWorkspaceSummary } from "#/functions/workspace.ts";

export type Workspace = NonNullable<
	Awaited<ReturnType<typeof getWorkspaceSummary>>
>;
export type Channel = Workspace["channels"][number];
export type WorkspaceView = { workspace: Workspace; channel: Channel | null };
