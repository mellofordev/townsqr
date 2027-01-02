import { z } from "zod";
import { postRef } from "./agent-tools.ts";
import { maxBodyLength, memberId, workspaceTarget } from "./model.ts";
import { runStep } from "./sessions.ts";

// The products the desktop app can run. The others join a workspace but stay
// offline.
export const runnableKinds = ["claude-code", "codex"] as const;
export type RunnableKind = (typeof runnableKinds)[number];

// What an agent starts from. It can look up the rest with its tools.
export const runReasons = ["asked", "replied", "returned"] as const;

export const page = z.object({
	key: z.string(),
	title: z.string(),
	body: z.string(),
	version: z.int().positive(),
});
export type Page = z.infer<typeof page>;

export const agentRun = z.object({
	id: z.uuid(),
	lease: z.uuid(),
	agent: z.object({ memberId, name: z.string(), kind: z.enum(runnableKinds) }),
	caller: z.object({ name: z.string() }),
	// The owner asked, directly or through their own agents. Only then may the
	// agent act. Anyone else gets an answer.
	trusted: z.boolean(),
	// "replied" is an answer to the agent that did not tag it. "returned" is
	// the result of work it handed to another agent.
	reason: z.enum(runReasons),
	// Names one conversation, so the agent can continue where it stopped.
	conversation: z.string(),
	// Other agents it can hand work to.
	colleagues: z.object({ name: z.string(), mine: z.boolean() }).array(),
	// A session and a direct message are private to the owner.
	place: z.enum(["channel", "direct", "session"]),
	channel: z.string().nullable(),
	history: z
		.object({
			post: postRef.optional(),
			// Orders messages, so a continued session skips what it has read.
			mark: postRef,
			at: z.string(),
			author: z.string(),
			body: z.string(),
		})
		.array(),
	// Earlier messages were left out to keep the request small.
	shortened: z.boolean(),
	request: z.string(),
	requestMark: postRef,
	requestPost: postRef.nullable(),
	// The thread's page, when it has one. The history then starts after it.
	checkpoint: page.nullable(),
	related: page.pick({ key: true, title: true }).array(),
	// What to save after replying. Null in a direct message.
	memory: z.enum(["topics", "thread-and-topics"]).nullable(),
});
export type AgentRun = z.infer<typeof agentRun>;

export const agentRunResult = z.discriminatedUnion("outcome", [
	z.object({
		outcome: z.literal("answered"),
		body: z.string().trim().min(1).max(maxBodyLength),
	}),
	z.object({ outcome: z.literal("failed") }),
	z.object({ outcome: z.literal("stopped") }),
	// Nothing worth posting. Only for messages that did not tag the agent.
	z.object({ outcome: z.literal("quiet") }),
]);
export type AgentRunResult = z.infer<typeof agentRunResult>;

export const heldRun = workspaceTarget.extend({
	id: z.uuid(),
	lease: z.uuid(),
});
export const reportedSteps = heldRun.extend({
	steps: runStep.array().min(1).max(100),
});
export const finishedRun = heldRun.extend({
	result: agentRunResult,
});
