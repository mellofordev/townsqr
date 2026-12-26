import { z } from "zod";
import { channelId, memberId, postId, workspaceTarget } from "./model.ts";

export const callLimit = 50;
// Video offers include codec descriptions for both camera and screen.
export const signalLimit = 65_536;

const source = z.enum(["camera", "screen"]);
export type VideoSource = z.infer<typeof source>;

const signal = z.discriminatedUnion("type", [
	z.object({
		type: z.enum(["offer", "answer"]),
		sdp: z.string().max(signalLimit),
	}),
	z.object({
		type: z.literal("ice"),
		candidate: z.string().max(2048),
		sdpMid: z.string().max(128).nullable(),
		usernameFragment: z.string().max(256).nullish(),
		sdpMLineIndex: z.int().nonnegative().nullable(),
	}),
]);

export const command = z.discriminatedUnion("type", [
	z.object({ type: z.literal("start") }),
	z.object({ type: z.literal("join"), postId }),
	z.object({ type: z.literal("leave") }),
	z.object({ type: z.literal("mute"), muted: z.boolean() }),
	z.object({ type: z.literal("video"), source, enabled: z.boolean() }),
	z.object({ type: z.literal("signal"), to: z.uuid(), signal }),
]);

export type Signal = z.infer<typeof signal>;
export type Command = z.infer<typeof command>;

export const participant = z.object({
	id: z.uuid(),
	memberId,
	name: z.string(),
	image: z.string().optional(),
	muted: z.boolean(),
	camera: z.boolean(),
	screen: z.boolean(),
});
export type Participant = z.infer<typeof participant>;

export const iceServers = z
	.array(
		z.object({
			urls: z.array(z.string().regex(/^(?:stun|turns?):[^\s]+$/)).min(1),
			username: z.string().optional(),
			credential: z.string().optional(),
		}),
	)
	.min(1);

export const liveTown = z.object({
	postId,
	count: z.int().positive().max(callLimit),
});
export type LiveTown = z.infer<typeof liveTown>;

export const townSnapshot = z.record(postId, liveTown.shape.count);
export type TownSnapshot = z.infer<typeof townSnapshot>;

const about = { channelId: channelId.optional() };
const observer = z.object({ ...about, self: z.null(), peers: z.tuple([]) });
const townEvent = z.union([
	observer.extend({
		type: z.literal("town"),
		postId: z.null(),
		count: z.literal(0),
	}),
	observer.extend({ type: z.literal("town"), ...liveTown.shape }),
	liveTown
		.extend({
			...about,
			type: z.literal("town"),
			self: participant.shape.id,
			peers: participant.array().min(1).max(callLimit),
		})
		.refine(({ self, peers, count }) => {
			const ids = new Set(peers.map((peer) => peer.id));
			return count === peers.length && ids.size === count && ids.has(self);
		}),
]);

export const roomEvent = z.union([
	z.object({ type: z.literal("workspace.removed") }),
	townEvent,
	z.object({ type: z.literal("iceServers"), servers: iceServers }),
	z.object({ type: z.literal("denied"), reason: z.string() }),
	z.object({ type: z.literal("signal"), from: participant.shape.id, signal }),
]);
export type RoomEvent = z.infer<typeof roomEvent>;

// Both ends of a socket accept only text frames matching their own schema.
export function decodeFrame<T>(
	schema: z.ZodType<T>,
	data: unknown,
): T | undefined {
	if (typeof data !== "string") return;
	let value: unknown;
	try {
		value = JSON.parse(data);
	} catch {
		return;
	}
	return schema.safeParse(value).data;
}

export const ticketRequest = workspaceTarget.extend({
	channelId: channelId.nullable(),
});
export const ticket = z.object({ ticket: z.string().min(1) });
