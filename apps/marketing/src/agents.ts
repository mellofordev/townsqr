import antigravity from "./assets/agents/antigravity.svg";
import claudeCode from "./assets/agents/claude-code.svg";
import codex from "./assets/agents/codex.svg";
import grokBuild from "./assets/agents/grok-build.svg";

export const agentLogos = {
	"Grok Build": grokBuild.src,
	"Claude Code": claudeCode.src,
	Codex: codex.src,
	Antigravity: antigravity.src,
};
export type Agent = keyof typeof agentLogos;
export const agents = Object.keys(agentLogos) as Agent[];
