export type WorkspaceBinding = `WORKSPACE_DB_${number}`;

export function isWorkspaceBinding(value: unknown): value is WorkspaceBinding {
	return typeof value === "string" && /^WORKSPACE_DB_\d+$/.test(value);
}
