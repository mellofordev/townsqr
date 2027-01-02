import { z } from "zod";
import { channelId, memberId, messageId, postId } from "./model.ts";
import {
	channelPreference,
	notification,
	notificationId,
} from "./notifications.ts";
import { emoji, mention, post, townSummary } from "./posts.ts";
import { presenceSnapshot } from "./presence.ts";
import { callLimit, roomEvent } from "./realtime.ts";
import { runStep, sessionId } from "./sessions.ts";

const epoch = z.int().nonnegative();
export const seq = z.int().nonnegative();

// Each viewer receives a change already shaped for them, as the API would
// return the entity. Dates travel as epoch milliseconds.
export const change = z.discriminatedUnion("kind", [
	z.object({
		kind: z.literal("post.created"),
		post: post.omit({ editedAt: true }).extend({ createdAt: epoch }),
	}),
	z.object({
		kind: z.literal("post.edited"),
		postId,
		channelId,
		body: z.string(),
		mentions: mention.array(),
		editedAt: epoch,
	}),
	z.object({
		kind: z.literal("post.deleted"),
		postId,
		channelId,
		removed: postId.array(),
	}),
	z.object({
		kind: z.literal("reaction.changed"),
		postId,
		channelId,
		emoji,
		count: z.int().nonnegative(),
		mine: z.boolean().optional(),
	}),
	z.object({
		kind: z.literal("town.changed"),
		postId,
		channelId,
		count: z.int().nonnegative().max(callLimit),
		summary: townSummary.optional(),
	}),
	z.object({
		kind: z.literal("dm.created"),
		peerId: memberId.nullable(),
		message: z.object({
			id: messageId,
			body: z.string(),
			createdAt: epoch,
			mine: z.boolean(),
		}),
	}),
	z.object({
		kind: z.literal("notification.created"),
		notification,
		unread: z.int().nonnegative(),
	}),
	z.object({
		kind: z.literal("notifications.changed"),
		read: z.union([z.literal("all"), notificationId.array()]),
		removed: notificationId.array(),
		unread: z.int().nonnegative(),
	}),
	z.object({
		kind: z.literal("notification.preference"),
		...channelPreference.shape,
	}),
	z.object({ kind: z.literal("session.changed"), sessionId }),
	z.object({
		kind: z.literal("workspace.changed"),
		channelId: channelId.optional(),
	}),
]);
export type Change = z.infer<typeof change>;

export const sequenced = z.object({ seq, change });
export type Sequenced = z.infer<typeof sequenced>;

// The workspace socket. A call socket uses the Town commands instead.
export const syncCommand = z.discriminatedUnion("type", [
	z.object({
		type: z.literal("hello"),
		since: seq.nullable(),
		channelId: channelId.nullable(),
		// A page from before agent sessions drops its connection on events it
		// does not know, so they go only to pages that ask for them.
		sessions: z.boolean().optional(),
	}),
	z.object({ type: z.literal("subscribe"), channelId: channelId.nullable() }),
	// Sent by the desktop app instead of a hello. The socket then only hears
	// about calls to its member's own agents, which are online while it is open.
	z.object({ type: z.literal("run-agents") }),
]);
export type SyncCommand = z.infer<typeof syncCommand>;

export const catchUpLimit = 500;

export const serverEvent = z.union([
	roomEvent,
	z.object({
		type: z.literal("changes"),
		changes: sequenced.array().max(catchUpLimit),
		seq,
	}),
	z.object({ type: z.literal("reset"), seq }),
	z.object({ type: z.literal("presence"), members: presenceSnapshot }),
	z.object({ type: z.literal("change"), ...sequenced.shape }),
	z.object({ type: z.literal("agents.called") }),
	z.object({ type: z.literal("agents.stopped"), runIds: z.uuid().array() }),
	z.object({
		type: z.literal("session.steps"),
		sessionId,
		runId: z.uuid(),
		// How many steps came before these.
		from: z.int().nonnegative(),
		steps: runStep.array(),
	}),
]);
export type ServerEvent = z.infer<typeof serverEvent>;
