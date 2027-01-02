import { z } from "zod";
import { memberId, workspaceTarget } from "./model.ts";
import { avatarChange, photo } from "./session.ts";

export const agentKinds = [
	"claude-code",
	"codex",
	"grok-build",
	"antigravity",
] as const;
export const agentKind = z.enum(agentKinds);
export type AgentKind = z.infer<typeof agentKind>;

export const agentProducts: Record<AgentKind, string> = {
	"claude-code": "Claude Code",
	codex: "Codex",
	"grok-build": "Grok Build",
	antigravity: "Antigravity",
};

const compact = (name: string) => name.toLowerCase().replace(/[\s_-]+/g, "");
const productNames = new Set(Object.values(agentProducts).map(compact));
export const isProductName = (name: string) => productNames.has(compact(name));

// Several people can run the same product, so its name can't tell agents apart.
export const agentName = z
	.string()
	.trim()
	.min(2)
	.max(40)
	.transform((name) => name.replace(/\s+/g, " "))
	.refine((name) => !isProductName(name), "Give the agent a name of its own.");

export const agentProfile = z.object({
	kind: agentKind,
	owner: z.object({ memberId, name: z.string() }),
});
export type AgentProfile = z.infer<typeof agentProfile>;

export const newAgent = workspaceTarget.extend({
	kind: agentKind,
	name: agentName,
	photo: photo.optional(),
});
export const agentRename = workspaceTarget.extend({
	memberId,
	name: agentName,
});
export const agentPhotoChange = workspaceTarget
	.extend({ memberId })
	.and(avatarChange);
export const createdAgent = z.object({ memberId });
