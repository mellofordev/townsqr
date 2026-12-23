import { callLimit } from "@townsqr/contract/realtime";
import { z } from "zod";
import { frameLimit, helperCount } from "./stripes.ts";

// Retain the original label. Peers only receive distributed cameras if
// they explicitly advertise support in their ready message.
export const label = "town-screen-v1";
const maxQueue = 256 * 1024;

const number = z.int().min(0).max(0xffffffff);
export const control = z.discriminatedUnion("type", [
	z.object({
		type: z.literal("ready"),
		helper: z.boolean(),
		cameras: z.boolean().optional(),
	}),
	z.object({
		type: z.literal("start"),
		source: z.enum(["screen", "camera"]).default("screen"),
		session: number,
		// The first five viewers each forward one lane to the rest.
		viewers: z
			.array(z.uuid())
			.min(helperCount)
			.max(callLimit - 1),
	}),
	z.object({
		type: z.literal("frame"),
		session: number,
		seq: number,
		key: z.boolean(),
		hash: z.string().length(44),
		size: z.int().positive().max(frameLimit),
	}),
	z.object({
		type: z.literal("playing"),
		session: number,
		seq: number.optional(),
	}),
	z.object({ type: z.literal("stop"), session: number }),
	z.object({
		type: z.enum(["include", "exclude"]),
		session: number,
		viewer: z.uuid(),
	}),
]);
export type Message = z.infer<typeof control>;
export type Plan = Extract<Message, { type: "start" }>;
export type Link = {
	channel: RTCDataChannel;
	connection: RTCPeerConnection;
	role?: "helper" | "viewer";
	cameras?: boolean;
};

export function mayHelp() {
	const nav = navigator as Navigator & {
		connection?: { saveData?: boolean };
		userAgentData?: { mobile: boolean };
	};
	return (
		!nav.connection?.saveData &&
		!nav.userAgentData?.mobile &&
		!/Android|iPhone|iPad/i.test(nav.userAgent)
	);
}

// All streams on this pair share an ICE path. Query it once until the
// browser signals a route change, instead of crossing into ICE per packet.
const paths = new WeakMap<RTCIceTransport, boolean>();
export function direct(link: Link) {
	if (link.channel.readyState !== "open") return false;
	const ice = link.connection.sctp?.transport?.iceTransport;
	if (!ice) return false;
	const cached = paths.get(ice);
	if (cached !== undefined) return cached;
	const pair = ice.getSelectedCandidatePair?.();
	if (!pair) return false;
	const usable = pair.local.type !== "relay" && pair.remote.type !== "relay";
	if ("onselectedcandidatepairchange" in ice) {
		paths.set(ice, usable);
		ice.addEventListener(
			"selectedcandidatepairchange",
			() => {
				paths.delete(ice);
			},
			{ once: true },
		);
	}
	return usable;
}

export function send(
	link: Link | undefined,
	message: Message | ArrayBuffer | string,
) {
	if (
		!link ||
		link.channel.readyState !== "open" ||
		link.channel.bufferedAmount >= maxQueue
	)
		return;
	try {
		if (message instanceof ArrayBuffer) {
			if (direct(link)) link.channel.send(message);
		} else
			link.channel.send(
				typeof message === "string" ? message : JSON.stringify(message),
			);
	} catch {
		// A lost lane can be reconstructed. A sustained stall expires the plan.
	}
}
