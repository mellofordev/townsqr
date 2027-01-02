import { runnableKinds } from "@townsqr/contract/agent-runs";
import type { AgentKind } from "@townsqr/contract/agents";

// Products the desktop app can run.
export const runsHere = (kind: AgentKind) =>
	runnableKinds.some((runnable) => runnable === kind);
