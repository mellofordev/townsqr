import { channelId, workspaceId } from "@townsqr/contract/model";
import { z } from "zod";

const claims = z.object({
	organizationId: workspaceId,
	channelId: channelId.nullable(),
	userId: z.string().min(1),
	sessionId: z.string().min(1),
	expiresAt: z.int(),
});
export type TicketClaims = z.infer<typeof claims>;

const ttl = 60_000;
const encoder = new TextEncoder();

function encode(bytes: Uint8Array) {
	return btoa(String.fromCharCode(...bytes))
		.replaceAll("+", "-")
		.replaceAll("/", "_")
		.replace(/=+$/, "");
}

function decode(value: string) {
	const base64 = value.replaceAll("-", "+").replaceAll("_", "/");
	return Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
}

function key(secret: string) {
	return crypto.subtle.importKey(
		"raw",
		encoder.encode(`realtime-ticket:${secret}`),
		{ name: "HMAC", hash: "SHA-256" },
		false,
		["sign", "verify"],
	);
}

// A WebSocket cannot carry an Authorization header, and cookies only work on
// the web origin. Every client trades its session for a one-minute ticket.
export async function signTicket(
	secret: string,
	ticket: Omit<TicketClaims, "expiresAt">,
) {
	const payload = encode(
		encoder.encode(JSON.stringify({ ...ticket, expiresAt: Date.now() + ttl })),
	);
	const signature = await crypto.subtle.sign(
		"HMAC",
		await key(secret),
		encoder.encode(payload),
	);
	return `${payload}.${encode(new Uint8Array(signature))}`;
}

export async function verifyTicket(secret: string, ticket: string | null) {
	const [payload, signature, extra] = ticket?.split(".") ?? [];
	if (!payload || !signature || extra !== undefined) return null;
	try {
		const valid = await crypto.subtle.verify(
			"HMAC",
			await key(secret),
			decode(signature),
			encoder.encode(payload),
		);
		if (!valid) return null;
		const parsed = claims.safeParse(
			JSON.parse(new TextDecoder().decode(decode(payload))),
		);
		return parsed.success && parsed.data.expiresAt > Date.now()
			? parsed.data
			: null;
	} catch {
		return null;
	}
}
