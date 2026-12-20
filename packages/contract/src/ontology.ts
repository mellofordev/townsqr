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

export const nodeStatuses = [
	"open_question",
	"answered",
	"decision",
	"superseded",
	"stale",
] as const;
export const nodeStatus = z.enum(nodeStatuses);
export type NodeStatus = z.infer<typeof nodeStatus>;
export const speechActs = ["question", "decision", "info"] as const;
export type SpeechAct = (typeof speechActs)[number];

export const structuralLinks = ["reply_to", "attaches", "links_to"] as const;
export const derivedLinks = [
	"answers",
	"resolves",
	"supersedes",
	"duplicates",
	"contradicts",
	"follows_up",
	"similar",
] as const;
export const linkTypes = [...structuralLinks, ...derivedLinks] as const;
export const linkType = z.enum(linkTypes);
export type LinkType = z.infer<typeof linkType>;
export type DerivedLinkType = (typeof derivedLinks)[number];
export const linkOrigin = z.enum(["structural", "derived"]);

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
	status: nodeStatus.nullable(),
	postId,
	threadId: postId,
	channel: z.object({ id: channelId, name: z.string(), slug: z.string() }),
	attachment: attachment.nullable(),
	author: person,
	mentions: person.array(),
});
export type OntologyNode = z.infer<typeof ontologyNode>;

export const ontologyLink = z.object({
	from: nodeId,
	to: nodeId,
	type: linkType,
	origin: linkOrigin,
	confidence: z.number(),
});
export type OntologyLink = z.infer<typeof ontologyLink>;

const query = z.string().trim().max(200);

export const ontologySearchInput = workspaceTarget.extend({
	query: query.optional(),
	channelId: channelId.optional(),
	personId: personId.optional(),
	kinds: nodeKind.array().max(nodeKinds.length).optional(),
	status: nodeStatus.optional(),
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
export const ontologyNeighborhood = z.object({
	node: ontologyNode,
	neighbors: ontologyNode.array(),
	links: ontologyLink.array(),
});
export type OntologyNeighborhood = z.infer<typeof ontologyNeighborhood>;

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
	supersededBy: nodeId.nullable(),
});
export const ontologyContext = z.object({
	question: z.string(),
	items: contextItem.array(),
	semantic: z.boolean(),
});
export type OntologyContext = z.infer<typeof ontologyContext>;

// `incoming` means the related node points at the triaged node, for example
// a reply that answers it.
export const relatedNode = z.object({
	node: ontologyNode,
	relation: linkType,
	incoming: z.boolean(),
	confidence: z.number(),
});
export type RelatedNode = z.infer<typeof relatedNode>;
export const ontologyTriage = z.object({
	node: ontologyNode,
	related: relatedNode.array(),
	people: person.array(),
});
export type OntologyTriage = z.infer<typeof ontologyTriage>;

export const ontologyCatchUp = z.object({
	since: z.date(),
	forYou: ontologyNode.array(),
	openQuestions: ontologyNode.array(),
	decisions: ontologyNode.array(),
});
export type OntologyCatchUp = z.infer<typeof ontologyCatchUp>;
