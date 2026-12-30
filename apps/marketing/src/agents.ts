import claudeCode from "./assets/agents/claude-code.svg";
import codex from "./assets/agents/codex.svg";
import cursor from "./assets/agents/cursor.svg";
import geminiCli from "./assets/agents/gemini-cli.svg";
import opencode from "./assets/agents/opencode.svg";

export const agentLogos = {
	"Claude Code": claudeCode.src,
	Codex: codex.src,
	Cursor: cursor.src,
	"Gemini CLI": geminiCli.src,
	OpenCode: opencode.src,
};
export type Agent = keyof typeof agentLogos;
export const agents = Object.keys(agentLogos) as Agent[];
