import { z } from "zod";
import type { searchKnowledge } from "#/functions/knowledge.ts";
import { channelId, postId, workspaceId } from "#/types/model.ts";
import { conceptKind } from "#/types/ontology.ts";

export const knowledgeQuery = z.object({
	organizationId: workspaceId,
	filesOnly: z.boolean().optional(),
	term: z.string().trim().max(120).optional(),
	tagKind: conceptKind.optional(),
	concept: z
		.object({ kind: conceptKind, key: z.string().trim().min(1).max(120) })
		.optional(),
	channelId: channelId.optional(),
	personId: z.string().min(1).max(128).optional(),
	threadId: postId.optional(),
	before: postId.optional(),
});

export type KnowledgeSource = Awaited<
	ReturnType<typeof searchKnowledge>
>["sources"][number];
