import { claim, finish, keep, report } from "#/modules/agents/runs.ts";
import { useTool } from "#/modules/agents/tools.ts";

export const agentOperations = { claim, keep, report, finish, useTool };
