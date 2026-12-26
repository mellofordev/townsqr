import type { MessageBatch } from "@cloudflare/workers-types";
import type { NodeId } from "@townsqr/contract/ontology";
import type { AppEnv } from "#/core/env.ts";
import { workspaceStub } from "#/engine/client.ts";

export type IngestMessage = { organizationId: string; nodeIds: NodeId[] };

export async function consume(batch: MessageBatch<IngestMessage>, env: AppEnv) {
	for (const message of batch.messages) {
		try {
			const { organizationId, nodeIds } = message.body;
			await workspaceStub(env, organizationId).ingest(nodeIds);
			message.ack();
		} catch (error) {
			console.warn("Knowledge batch failed", error);
			message.retry();
		}
	}
}
