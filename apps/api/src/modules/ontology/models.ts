import type { NodeId } from "@townsqr/contract/ontology";
import { z } from "zod";
import type { AppEnv } from "#/core/env.ts";

export const embeddingModel = "@cf/google/embeddinggemma-2";
export const vectorModel = "embeddinggemma-2@768";

const embeddings = z.object({
	data: z.object({ index: z.int(), embedding: z.number().array() }).array(),
});

function vectorsOf(output: unknown) {
	return embeddings
		.parse(output)
		.data.sort((a, b) => a.index - b.index)
		.map((item) => item.embedding);
}

export type Media = { type: "image" | "video"; dataUri: string };

export function embedder(env: AppEnv) {
	const ai = env.AI;
	if (!ai) return null;
	return {
		async documents(texts: string[], title = "none") {
			if (!texts.length) return [];
			return vectorsOf(
				await ai.run(embeddingModel, {
					input: texts.map((text) => `title: ${title} | text: ${text}`),
				}),
			);
		},
		async query(text: string) {
			const [vector] = vectorsOf(
				await ai.run(embeddingModel, {
					input: [`task: search result | query: ${text}`],
				}),
			);
			if (!vector) throw new Error("Embedding response was empty");
			return vector;
		},
		async media({ type, dataUri }: Media) {
			const part =
				type === "image"
					? { type: "image_url", image_url: { url: dataUri } }
					: { type: "video_url", video_url: { url: dataUri } };
			const [vector] = vectorsOf(
				await ai.run(embeddingModel, {
					messages: [[{ role: "user", content: [part] }]],
				}),
			);
			if (!vector) throw new Error("Embedding response was empty");
			return vector;
		},
	};
}
export type Embedder = NonNullable<ReturnType<typeof embedder>>;

export type VectorMatch = { nodeId: NodeId; score: number };

export function vectorId(nodeId: NodeId, chunk: number) {
	return `${nodeId}:${chunk}`;
}

// Vectorize rejects filters over 2048 bytes. Larger channel lists are
// filtered against the workspace's tables after the query instead.
const maxFilteredChannels = 40;

export function vectorStore(env: AppEnv) {
	const index = env.KNOWLEDGE_INDEX;
	if (!index) return null;
	return {
		async upsert(
			namespace: string,
			vectors: { id: string; values: number[]; channelId: string }[],
		) {
			for (let i = 0; i < vectors.length; i += 500)
				await index.upsert(
					vectors.slice(i, i + 500).map(({ id, values, channelId }) => ({
						id,
						values,
						namespace,
						metadata: { channel_id: channelId },
					})),
				);
		},
		async query(
			namespace: string,
			vector: number[],
			{ topK, channelIds }: { topK: number; channelIds?: string[] },
		): Promise<VectorMatch[]> {
			if (channelIds && !channelIds.length) return [];
			const filter =
				channelIds && channelIds.length <= maxFilteredChannels
					? { channel_id: { $in: channelIds } }
					: undefined;
			const { matches } = await index.query(vector, {
				topK,
				namespace,
				...(filter ? { filter } : {}),
			});
			const best = new Map<NodeId, number>();
			for (const match of matches) {
				const nodeId = match.id.slice(0, match.id.lastIndexOf(":")) as NodeId;
				best.set(nodeId, Math.max(best.get(nodeId) ?? -1, match.score));
			}
			return [...best].map(([nodeId, score]) => ({ nodeId, score }));
		},
		async valuesOf(id: string) {
			const [vector] = await index.getByIds([id]);
			return vector ? [...vector.values] : null;
		},
		async remove(ids: string[]) {
			for (let i = 0; i < ids.length; i += 100)
				await index.deleteByIds(ids.slice(i, i + 100));
		},
	};
}
export type VectorStore = NonNullable<ReturnType<typeof vectorStore>>;
