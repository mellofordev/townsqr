import type { AiBinding, AppEnv } from "#/server/env.ts";

const dims = 768;
const prefixes = ["title: none | text: ", "task: search result | query: "];

function words(text: string) {
	let value = text;
	for (const prefix of prefixes)
		if (value.startsWith(prefix)) value = value.slice(prefix.length);
	return value.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) ?? [];
}

function hash(word: string) {
	let h = 2166136261;
	for (const char of word)
		h = Math.imul(h ^ (char.codePointAt(0) ?? 0), 16777619);
	return Math.abs(h) % dims;
}

export function embed(text: string) {
	const vector = new Array<number>(dims).fill(0);
	for (const word of words(text))
		vector[hash(word)] = (vector[hash(word)] ?? 0) + 1;
	const norm = Math.hypot(...vector) || 1;
	return vector.map((v) => v / norm);
}

type Call = { model: string; input: Record<string, unknown> };

export function fakeAi(calls: Call[] = []): AiBinding {
	return {
		async run(model, input) {
			calls.push({ model, input });
			if (model.includes("embeddinggemma")) {
				const texts = Array.isArray(input.input)
					? (input.input as string[])
					: (input.messages as unknown[]).map((_, i) => `media item ${i}`);
				return {
					data: texts.map((text, index) => ({ index, embedding: embed(text) })),
				};
			}
			const messages = input.messages as { content: string }[];
			const prompt = messages.at(-1)?.content ?? "";
			const [subjectPart, ...candidateParts] =
				prompt.split(/\n\nCANDIDATE \d+:\n/);
			const subject = (subjectPart ?? "").replace(/^SUBJECT:\n/, "");
			let act = subject.includes("?") ? "question" : "info";
			if (/decided/i.test(subject)) act = "decision";
			const links = candidateParts.map((candidate, index) => {
				if (/^answer/i.test(subject) && candidate.includes("?"))
					return { candidate: index, relation: "answers", confidence: 0.9 };
				if (/instead/i.test(subject) && /decided/i.test(candidate))
					return { candidate: index, relation: "supersedes", confidence: 0.9 };
				return { candidate: index, relation: "none", confidence: 0.1 };
			});
			return { response: { act, links } };
		},
	};
}

type Stored = {
	id: string;
	values: number[];
	namespace?: string;
	metadata?: Record<string, unknown>;
};

export function fakeIndex() {
	const vectors = new Map<string, Stored>();
	const index = {
		vectors,
		async upsert(items: Stored[]) {
			for (const item of items) vectors.set(item.id, item);
			return { ids: items.map((i) => i.id), count: items.length };
		},
		async query(
			vector: number[],
			options: {
				topK?: number;
				namespace?: string;
				filter?: { channel_id?: { $in: string[] } };
			},
		) {
			const allowed = options.filter?.channel_id?.$in;
			const matches = [...vectors.values()]
				.filter((v) => v.namespace === options.namespace)
				.filter(
					(v) => !allowed || allowed.includes(String(v.metadata?.channel_id)),
				)
				.map((v) => ({
					id: v.id,
					score: v.values.reduce((sum, x, i) => sum + x * (vector[i] ?? 0), 0),
				}))
				.sort((a, b) => b.score - a.score)
				.slice(0, options.topK ?? 5);
			return { matches, count: matches.length };
		},
		async deleteByIds(ids: string[]) {
			for (const id of ids) vectors.delete(id);
			return { ids, count: ids.length };
		},
	};
	return index;
}

export function withOntologyServices(env: AppEnv) {
	const calls: Call[] = [];
	const index = fakeIndex();
	env.AI = fakeAi(calls);
	env.KNOWLEDGE_INDEX = index as unknown as AppEnv["KNOWLEDGE_INDEX"];
	return { calls, index };
}
