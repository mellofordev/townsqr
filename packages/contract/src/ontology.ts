import { z } from "zod";
import { channelId } from "./model.ts";

// A concept is identified by (workspace, kind, key). Labels are local to each
// source so even the spelling of a private reference stays private.
export const kinds = ["project", "team", "decision", "topic"] as const;
export const conceptKind = z.enum(kinds);
export type ConceptKind = z.infer<typeof conceptKind>;
export const concept = z.object({
	kind: conceptKind,
	key: z.string(),
	label: z.string(),
});
export type Concept = z.infer<typeof concept>;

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

export function* conceptSpans(body: string) {
	for (const match of body.matchAll(/\[\[([a-z]+):([^[\]\r\n]{1,80})\]\]/gi)) {
		const kind = conceptKind.safeParse(match[1]?.toLowerCase());
		const label = (match[2] ?? "").trim().replace(/\s+/gu, " ");
		const key = conceptKey(label);
		if (!kind.success || !key || key.length > 120) continue;
		yield {
			start: match.index,
			end: match.index + match[0].length,
			concept: { kind: kind.data, key, label },
		};
	}
}

export function references(body: string) {
	const items = new Map<string, Concept>();
	for (const { concept } of conceptSpans(body)) {
		const id = `${concept.kind}:${concept.key}`;
		if (!items.has(id)) items.set(id, concept);
	}
	return [...items.values()];
}
