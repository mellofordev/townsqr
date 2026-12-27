import { z } from "zod";
import { attachment } from "./attachments.ts";
import { channelId, memberId, postId, workspaceTarget } from "./model.ts";

export const nodeId = z.uuid().brand<"NodeId">();
export type NodeId = z.infer<typeof nodeId>;
export const nodeKinds = ["post", "reply", "artifact", "town"] as const;
export const nodeKind = z.enum(nodeKinds);
export type NodeKind = z.infer<typeof nodeKind>;
export const modalities = ["text", "image", "video", "file"] as const;

export const personId = z.uuid().brand<"PersonId">();
export type PersonId = z.infer<typeof personId>;
export const entityTypes = ["person"] as const;

export const linkTypes = ["reply_to", "attaches", "links_to"] as const;
export const relation = z.enum([...linkTypes, "related"]);
export type Relation = z.infer<typeof relation>;

export const person = z.object({
	id: personId,
	memberId: memberId.nullable(),
	name: z.string(),
	image: z.string().optional(),
});
export type Person = z.infer<typeof person>;

export const ontologyNode = z.object({
	id: nodeId,
	kind: nodeKind,
	text: z.string(),
	createdAt: z.date(),
	postId,
	threadId: postId,
	channel: z.object({ id: channelId, name: z.string(), slug: z.string() }),
	attachment: attachment.nullable(),
	author: person,
	mentions: person.array(),
});
export type OntologyNode = z.infer<typeof ontologyNode>;

const query = z.string().trim().max(200);

export const ontologySearchInput = workspaceTarget.extend({
	query: query.optional(),
	channelId: channelId.optional(),
	personId: personId.optional(),
	kinds: nodeKind.array().max(nodeKinds.length).optional(),
	before: nodeId.optional(),
});
export type OntologySearchInput = z.infer<typeof ontologySearchInput>;
export type OntologyFilters = Omit<
	OntologySearchInput,
	"organizationId" | "before"
>;

export const ontologySearchResult = z.object({
	nodes: ontologyNode.array(),
	before: nodeId.nullable(),
	semantic: z.boolean(),
});
export type OntologySearchResult = z.infer<typeof ontologySearchResult>;

export const ontologyNodeInput = workspaceTarget.extend({ nodeId });
// `related` nodes come from retrieval and have no stored link. `incoming` means
// the other node points at this one, for example a reply to it.
export const relatedNode = z.object({
	node: ontologyNode,
	relation,
	incoming: z.boolean(),
});
export type RelatedNode = z.infer<typeof relatedNode>;
export const ontologyConnections = z.object({
	node: ontologyNode,
	related: relatedNode.array(),
	people: person.array(),
});
export type OntologyConnections = z.infer<typeof ontologyConnections>;

// A context pack for an agent or a reader. When an audience channel is set,
// every source is also readable by everyone who can read that channel.
export const ontologyContextInput = workspaceTarget.extend({
	question: query.pipe(z.string().min(1)),
	audienceChannelId: channelId.optional(),
	limit: z.int().min(1).max(20).optional(),
});
export const contextItem = z.object({
	node: ontologyNode,
	score: z.number(),
	thread: ontologyNode.array(),
});
export const ontologyContext = z.object({
	question: z.string(),
	items: contextItem.array(),
	semantic: z.boolean(),
});
export type OntologyContext = z.infer<typeof ontologyContext>;

export const ontologyCatchUp = z.object({
	since: z.date(),
	forYou: ontologyNode.array(),
});
export type OntologyCatchUp = z.infer<typeof ontologyCatchUp>;
