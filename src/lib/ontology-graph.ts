import { z } from "zod";
import { conceptKey } from "#/lib/ontology.ts";
import type { KnowledgeSource } from "#/types/knowledge.ts";
import { channelId, type PostId } from "#/types/model.ts";
import { conceptKind } from "#/types/ontology.ts";

export const entityRef = z.union([
	z.object({
		kind: conceptKind,
		key: z.string().transform(conceptKey).pipe(z.string().min(1).max(120)),
	}),
	z.object({ kind: z.literal("channel"), key: channelId }),
	z.object({ kind: z.literal("person"), key: z.string().min(1).max(128) }),
]);
export type EntityRef = z.infer<typeof entityRef>;

export function entityFilter(ref?: EntityRef) {
	if (!ref) return {};
	if (ref.kind === "channel") return { channelId: ref.key };
	if (ref.kind === "person") return { personId: ref.key };
	return { concept: ref };
}

export function entityId(ref: EntityRef) {
	return `${ref.kind}:${ref.key}`;
}

type Role = "author" | "tagged" | "channel" | "concept";

export type Entity = {
	id: string;
	ref: EntityRef;
	label: string;
	image?: string;
	sources: Map<PostId, Role>;
};

// Every node and relationship is derived from the same permission-checked
// results as the source panel. Names alone never identify people.
export function entitiesFor(sources: KnowledgeSource[]) {
	const nodes = new Map<string, Entity>();
	for (const post of sources) {
		function add(ref: EntityRef, label: string, role: Role, image?: string) {
			const id = entityId(ref);
			let node = nodes.get(id);
			if (!node) {
				node = { id, ref, label, image, sources: new Map() };
				nodes.set(id, node);
			}
			if (role === "author") {
				node.label = label;
				node.image = image;
			}
			if (!node.sources.has(post.id)) node.sources.set(post.id, role);
		}
		for (const { kind, key, label } of post.mentions)
			add({ kind, key }, label, "concept");
		const { authoredBy: author, inChannel: channel } = post;
		add({ kind: "channel", key: channel.id }, channel.name, "channel");
		if (author.memberId)
			add(
				{ kind: "person", key: author.memberId },
				author.name,
				"author",
				author.image,
			);
		for (const person of post.taggedPeople)
			add({ kind: "person", key: person.memberId }, person.name, "tagged");
	}
	return [...nodes.values()].sort((a, b) => b.sources.size - a.sources.size);
}

function relationship(from: Role, to: Role) {
	if (from === "author") return to === "channel" ? "posted in" : "mentioned";
	if (to === "author")
		return from === "channel" ? "has posts by" : "mentioned by";
	if (to === "channel") return "mentioned in";
	if (from === "channel") return "has mentions of";
	return "mentioned with";
}

export type Connection = {
	from: Entity;
	to: Entity;
	relation: string;
	posts: Set<PostId>;
};

// Project only the visible nodes. A single post can contain hundreds of
// tags, so never materialize every pair in the workspace.
export function connectionsFor(nodes: Entity[]) {
	const edges: Connection[] = [];
	for (const [i, from] of nodes.entries()) {
		for (const to of nodes.slice(i + 1)) {
			const posts = new Set<PostId>();
			const relations = new Set<string>();
			for (const [id, role] of from.sources) {
				const other = to.sources.get(id);
				if (!other) continue;
				posts.add(id);
				relations.add(relationship(role, other));
			}
			if (posts.size)
				edges.push({
					from,
					to,
					posts,
					relation:
						relations.size === 1 ? ([...relations][0] ?? "") : "appears with",
				});
		}
	}
	return edges;
}
