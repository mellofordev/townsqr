import { z } from "zod";
import { attachment } from "./attachments.ts";
import { channelId, memberId, postId, workspaceId } from "./model.ts";
import { concept, conceptKind } from "./ontology.ts";
import { mention } from "./posts.ts";

export const knowledgeQuery = z.object({
	organizationId: workspaceId,
	filesOnly: z.boolean().optional(),
	term: z.string().trim().max(120).optional(),
	tagKind: conceptKind.optional(),
	concept: z
		.object({ kind: conceptKind, key: z.string().trim().min(1).max(120) })
		.optional(),
	channelId: channelId.optional(),
	personId: memberId.optional(),
	threadId: postId.optional(),
	before: postId.optional(),
});
export type KnowledgeQuery = z.infer<typeof knowledgeQuery>;
export type KnowledgeFilters = Omit<
	KnowledgeQuery,
	"organizationId" | "before"
>;

// Each result is a post with typed links to its author, channel, parent,
// thread and concepts. The same shape can back an agent tool.
export const knowledgeSource = z.object({
	id: postId,
	threadId: postId,
	replyTo: postId.nullable(),
	body: z.string(),
	attachments: attachment.array(),
	createdAt: z.date(),
	taggedPeople: mention.array(),
	inChannel: z.object({ id: channelId, name: z.string(), slug: z.string() }),
	authoredBy: z.object({
		memberId: memberId.nullable(),
		name: z.string(),
		image: z.string().optional(),
	}),
	mentions: concept.array(),
});
export type KnowledgeSource = z.infer<typeof knowledgeSource>;

export const knowledgeResults = z.object({
	organizationId: workspaceId,
	sources: knowledgeSource.array(),
	before: postId.nullable(),
});
