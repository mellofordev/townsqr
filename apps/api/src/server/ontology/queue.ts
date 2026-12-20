import { waitUntil } from "cloudflare:workers";
import type { MessageBatch } from "@cloudflare/workers-types";
import type { NodeId } from "@townsqr/contract/ontology";
import type { AppEnv } from "#/server/env.ts";
import { ingest, type Placement } from "./ingest.ts";

export type IngestMessage = Placement & { nodeIds: NodeId[] };

// A failed send leaves nodes pending for the hourly consolidation pass.
export async function enqueue(
	env: AppEnv,
	placement: Placement,
	nodeIds: readonly NodeId[],
) {
	if (!nodeIds.length) return;
	const message: IngestMessage = { ...placement, nodeIds: [...nodeIds] };
	try {
		if (env.KNOWLEDGE_QUEUE) await env.KNOWLEDGE_QUEUE.send(message);
		else waitUntil(ingest(env, placement, message.nodeIds));
	} catch (error) {
		console.warn("Could not queue knowledge ingest", error);
	}
}

export async function consume(batch: MessageBatch<IngestMessage>, env: AppEnv) {
	for (const message of batch.messages) {
		try {
			await ingest(env, message.body, message.body.nodeIds);
			message.ack();
		} catch (error) {
			console.warn("Knowledge batch failed", error);
			message.retry();
		}
	}
}
