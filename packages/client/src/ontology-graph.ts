import type { KnowledgeSource } from "@townsqr/contract/knowledge";
import type { PostId } from "@townsqr/contract/model";
import type { EntityRef } from "@townsqr/contract/ontology";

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

export function graphLimit(space: number) {
	if (space < 355) return 5;
	return space < 410 ? 7 : 9;
}

export function projectGraph(
	sources: KnowledgeSource[],
	focus: EntityRef | undefined,
	limit: number,
) {
	const entities = entitiesFor(sources);
	const center = focus && entities.find((node) => node.id === entityId(focus));
	// Keep the overview readable even for heavily tagged posts. The full
	// index remains navigable and each selection runs a fresh scoped query.
	const anchor =
		center ??
		entities.find((node) => node.ref.kind === "project") ??
		entities[0];
	const nodes = anchor
		? [
				anchor,
				...entities.filter((node) => node !== anchor).slice(0, limit - 1),
			]
		: [];
	return { entities, center, nodes, edges: connectionsFor(nodes) };
}
