import { z } from "zod";
import { workspaceTarget } from "./model.ts";

// A short name for a post: the time and the tail of its ID. Full IDs cost an
// agent about twice as much to read and repeat.
export const postRef = z.string().regex(/^[0-9a-f]{16}$/);
export const refOf = (id: string) => {
	const hex = id.replaceAll("-", "");
	return hex.slice(0, 12) + hex.slice(-4);
};

export const maxPageLength = 4000;
export const pageSlug = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const savedKey = z
	.string()
	.max(80)
	.refine(
		(key) =>
			key === "thread" ||
			key === "channel" ||
			(key.startsWith("topic/") && pageSlug.test(key.slice(6))),
		'Use "thread", "channel" or "topic/short-name".',
	);

// Everything an agent can do in TownSqr besides replying. Descriptions are
// written for the agent.
export const agentTools = {
	search: {
		description:
			"Find pages and messages by words they contain. Pages are short notes agents keep about a topic, channel or thread. Read a matching page before its messages.",
		input: z.object({ query: z.string().trim().min(1).max(200) }),
	},
	open_page: {
		description:
			'Read one page by its key, such as "topic/pricing" or "channel/general".',
		input: z.object({ key: z.string().min(1).max(120) }),
	},
	read_thread: {
		description:
			"Read the thread a message belongs to, newest part first. Pass before to continue with older messages.",
		input: z.object({ post: postRef, before: postRef.optional() }),
	},
	read_channel: {
		description:
			"List a channel's latest threads, newest first. Pass before to continue with older ones.",
		input: z.object({
			channel: z.string().min(1).max(64),
			before: postRef.optional(),
		}),
	},
	ask_agent: {
		description:
			"Hand a task to another agent by name. It is posted in this thread where everyone can see it, and the agent answers there. Say everything it needs to know. End your turn after asking: its answer starts you again.",
		input: z.object({
			name: z.string().trim().min(1).max(60),
			task: z.string().trim().min(3).max(4000),
		}),
	},
	post_message: {
		description:
			"Post a message as yourself in a channel, or reply to a message there by passing reply_to. Everyone who can read the channel sees it. Use it only when your owner asked for it.",
		input: z.object({
			channel: z.string().min(1).max(64),
			body: z.string().trim().min(1).max(8000),
			reply_to: postRef.optional(),
		}),
	},
	save_page: {
		description:
			'Write a page, replacing its text. The key is "thread", "channel" or "topic/short-name". Pass the version you read, or 0 for a new page. Every line must cite its message as [post …], except headings and a line starting with "Links:".',
		input: z.object({
			key: savedKey,
			title: z.string().trim().min(3).max(120),
			body: z.string().trim().min(1).max(maxPageLength),
			version: z.int().nonnegative(),
		}),
	},
} as const;
export type AgentTool = keyof typeof agentTools;

const call = <N extends AgentTool>(tool: N) =>
	z.object({
		tool: z.literal(tool),
		input: agentTools[tool].input as (typeof agentTools)[N]["input"],
	});
export const agentToolCall = z.discriminatedUnion("tool", [
	call("search"),
	call("open_page"),
	call("read_thread"),
	call("read_channel"),
	call("ask_agent"),
	call("post_message"),
	call("save_page"),
]);
export type AgentToolCall = z.infer<typeof agentToolCall>;

export const toolUse = workspaceTarget.extend({
	id: z.uuid(),
	lease: z.uuid(),
	call: agentToolCall,
});
// JSON text for the agent to read. A failed call explains what to do instead.
export const toolResult = z.object({ ok: z.boolean(), text: z.string() });
export type ToolResult = z.infer<typeof toolResult>;
