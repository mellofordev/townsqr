import { z } from "zod";

export const huddleLimit = 6;

const signal = z.discriminatedUnion("type", [
	z.object({ type: z.enum(["offer", "answer"]), sdp: z.string().max(16_384) }),
	z.object({
		type: z.literal("ice"),
		candidate: z.string().max(2048),
		sdpMid: z.string().max(128).nullable(),
		sdpMLineIndex: z.int().nonnegative().nullable(),
	}),
]);

export const command = z.discriminatedUnion("type", [
	z.object({ type: z.literal("join") }),
	z.object({ type: z.literal("leave") }),
	z.object({ type: z.literal("mute"), muted: z.boolean() }),
	z.object({ type: z.literal("signal"), to: z.uuid(), signal }),
]);

export type Signal = z.infer<typeof signal>;
export type Command = z.infer<typeof command>;
export type Participant = { id: string; name: string; muted: boolean };
export type RoomEvent =
	| { type: "feed.changed" | "workspace.changed" }
	| { type: "huddle"; count: number; self: string | null; peers: Participant[] }
	| { type: "denied"; reason: string }
	| { type: "signal"; from: string; signal: Signal };
