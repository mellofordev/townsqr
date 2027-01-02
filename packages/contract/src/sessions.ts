import { z } from "zod";
import { agentKind } from "./agents.ts";
import { maxBodyLength, memberId, workspaceTarget } from "./model.ts";
import { maxMentions, mention } from "./posts.ts";

// A private board where one person works with their own agents. Nobody else in
// the workspace can read it, managers included.
export const sessionId = z.uuid();
export const sessionTarget = workspaceTarget.extend({ sessionId });
const title = z.string().trim().min(1).max(120);

// What an agent is doing, in a few words. The full output stays on the
// computer that runs it.
export const stepKinds = [
	"note",
	"command",
	"edit",
	"read",
	"web",
	"workspace",
	"tool",
] as const;
export const runStep = z.object({
	kind: z.enum(stepKinds),
	text: z.string().min(1).max(600),
});
export type RunStep = z.infer<typeof runStep>;
export const maxSteps = 400;

const epoch = z.int().nonnegative();

export const session = z.object({
	id: sessionId,
	title: z.string(),
	// The project's name. Its path stays on the owner's computer.
	project: z.string().nullable(),
	agentId: memberId,
	activeAt: epoch,
	unread: z.boolean(),
	state: z.enum(["idle", "waiting", "working"]),
});
export type Session = z.infer<typeof session>;

export const sessionMessage = z.object({
	id: z.uuid(),
	author: z.object({
		memberId,
		name: z.string(),
		image: z.string().optional(),
		agent: agentKind.optional(),
	}),
	mine: z.boolean(),
	body: z.string(),
	mentions: mention.array(),
	createdAt: epoch,
	// The work behind an agent's message.
	work: z
		.object({
			runId: z.uuid(),
			duration: epoch,
			steps: z.int().nonnegative(),
		})
		.optional(),
});
export type SessionMessage = z.infer<typeof sessionMessage>;

export const activeRun = z.object({
	id: z.uuid(),
	agentId: memberId,
	startedAt: epoch.nullable(),
	steps: runStep.array(),
});
export type ActiveRun = z.infer<typeof activeRun>;

export const sessionDetail = session.extend({
	messages: sessionMessage.array(),
	earlier: z.boolean(),
	runs: activeRun.array(),
});
export type SessionDetail = z.infer<typeof sessionDetail>;

export const sessionPage = 100;
export const sessionLookup = sessionTarget.extend({
	limit: z.int().positive().max(2000).default(sessionPage),
});

const message = {
	body: z.string().trim().min(1).max(maxBodyLength),
	mentions: z.array(mention).max(maxMentions).default([]),
};
// The client picks the ID, so the desktop app knows a session's project
// before its first message can start any work.
export const newSession = sessionTarget.extend({
	...message,
	agentId: memberId,
	project: z.string().trim().min(1).max(120).nullable(),
});
export const newSessionMessage = sessionTarget.extend(message);
export const sessionRename = sessionTarget.extend({ title });
export const sessionProject = sessionTarget.extend({
	project: newSession.shape.project,
});
export const runTarget = workspaceTarget.extend({ runId: z.uuid() });
