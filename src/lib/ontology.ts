import { type Concept, conceptKind } from "#/types/ontology.ts";

export function conceptKey(value: string) {
	return value.normalize("NFKC").trim().replace(/\s+/gu, " ").toLowerCase();
}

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
