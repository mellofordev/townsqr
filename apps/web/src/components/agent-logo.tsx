import { type AgentKind, agentProducts } from "@townsqr/contract/agents";
import antigravity from "#/assets/agents/antigravity.svg";
import claudeCode from "#/assets/agents/claude-code.svg";
import codex from "#/assets/agents/codex.svg";
import grokBuild from "#/assets/agents/grok-build.svg";
import { cn } from "#/lib/utils.ts";

const logos: Record<AgentKind, string> = {
	"claude-code": claudeCode,
	codex,
	"grok-build": grokBuild,
	antigravity,
};

export function AgentLogo({
	kind,
	className,
}: {
	kind: AgentKind;
	className?: string;
}) {
	return (
		<img
			src={logos[kind]}
			alt=""
			className={cn(
				"shrink-0 object-contain",
				kind === "grok-build" && "dark:invert",
				className,
			)}
		/>
	);
}

export function PoweredBy({
	kind,
	className,
}: {
	kind: AgentKind;
	className?: string;
}) {
	return (
		<span
			className={cn(
				"inline-flex min-w-0 max-w-full items-center gap-1 whitespace-nowrap text-muted-foreground",
				className,
			)}
		>
			Powered by
			<AgentLogo kind={kind} className="size-[1.1em]" />
			<span className="truncate">{agentProducts[kind]}</span>
		</span>
	);
}
