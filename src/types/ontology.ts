import { z } from "zod";
import { channelId } from "#/types/model.ts";

// A concept is identified by (workspace, kind, key). Labels are local to each
// source so even the spelling of a private reference stays private.
export const kinds = ["project", "team", "decision", "topic"] as const;
export const conceptKind = z.enum(kinds);
export type Concept = {
	kind: (typeof kinds)[number];
	key: string;
	label: string;
};

export function conceptKey(value: string) {
	return value.normalize("NFKC").trim().replace(/\s+/gu, " ").toLowerCase();
}

export const entityRef = z.union([
	z.object({
		kind: conceptKind,
		key: z.string().transform(conceptKey).pipe(z.string().min(1).max(120)),
	}),
	z.object({ kind: z.literal("channel"), key: channelId }),
	z.object({ kind: z.literal("person"), key: z.string().min(1).max(128) }),
]);
export type EntityRef = z.infer<typeof entityRef>;
