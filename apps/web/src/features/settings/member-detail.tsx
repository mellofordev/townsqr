import type { AgentProfile } from "@townsqr/contract/agents";
import { PoweredBy } from "#/components/agent-logo.tsx";

export function MemberDetail({
	member: { agent, email },
}: {
	member: { agent?: AgentProfile; email: string | null };
}) {
	if (!agent) return email;
	return (
		<span className="flex min-w-0 gap-1">
			<PoweredBy kind={agent.kind} />
			<span className="truncate">· {agent.owner.name}</span>
		</span>
	);
}
