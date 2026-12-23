import type { ChannelId } from "@townsqr/contract/model";
import type {
	NodeId,
	OntologyContext,
	OntologyFilters,
	OntologyLink,
	OntologyNeighborhood,
	OntologyNode,
	OntologySearchInput,
	OntologyTriage,
	RelatedNode,
} from "@townsqr/contract/ontology";
import { and, desc, eq, inArray, ne, or, type SQL, sql } from "drizzle-orm";
import { getEnv } from "#/core/env.ts";
import { appError } from "#/core/errors.ts";
import {
	channelMember,
	link,
	node,
	nodeMention,
	organizationChannel,
	readState,
} from "#/db/schema/workspace.ts";
import type { WorkspaceScope } from "#/modules/workspaces/membership.ts";
import { visibleChannel } from "#/modules/workspaces/permissions.ts";
import { embedder, vectorStore } from "./models.ts";
import {
	hydrate,
	personFor,
	readableChannelIds,
	readableNode,
} from "./read.ts";

const pageSize = 30;
const day = 24 * 60 * 60 * 1000;

function filterConditions(filters: OntologyFilters) {
	return and(
		filters.channelId ? eq(node.channelId, filters.channelId) : undefined,
		filters.personId
			? or(
					eq(node.authorId, filters.personId),
					sql`exists (select 1 from ${nodeMention} where ${nodeMention.nodeId} = ${node.id} and ${nodeMention.personId} = ${filters.personId})`,
				)
			: undefined,
		filters.kinds?.length ? inArray(node.kind, filters.kinds) : undefined,
		filters.status ? eq(node.status, filters.status) : undefined,
	);
}

function ftsExpression(query: string) {
	const words = query
		.split(/\s+/u)
		.filter((word) => [...word].length >= 3)
		.slice(0, 12);
	if (!words.length) return null;
	return words.map((word) => `"${word.replaceAll('"', '""')}"`).join(" OR ");
}

async function keywordCandidates(
	scope: WorkspaceScope,
	query: string,
	conditions: SQL | undefined,
	limit: number,
) {
	const expression = ftsExpression(query);
	const where = and(readableNode(scope.workspace), conditions);
	if (!expression) {
		const rows = await scope.db
			.select({ id: node.id })
			.from(node)
			.where(and(where, sql`instr(lower(${node.text}), lower(${query})) > 0`))
			.orderBy(desc(node.createdAt))
			.limit(limit);
		return rows.map((row) => row.id);
	}
	const rows = await scope.db.all<{ id: NodeId }>(sql`
		select ${node.id} as id from node_fts
		join ${node} on ${node.ftsId} = node_fts.rowid
		where node_fts match ${expression} ${where ? sql`and ${where}` : sql``}
		order by bm25(node_fts) limit ${limit}
	`);
	return rows.map((row) => row.id);
}

async function vectorCandidates(
	scope: WorkspaceScope,
	query: string,
	limit: number,
) {
	const env = getEnv();
	const embed = embedder(env);
	const vectors = vectorStore(env);
	if (!embed || !vectors) return null;
	try {
		const channelIds = await readableChannelIds(scope);
		const matches = await vectors.query(
			scope.workspace.id,
			await embed.query(query),
			{ topK: limit, channelIds },
		);
		return matches.sort((a, b) => b.score - a.score).map((m) => m.nodeId);
	} catch (error) {
		console.warn("Semantic search failed", error);
		return null;
	}
}

const statusFactor: Record<string, number> = {
	decision: 1.25,
	open_question: 1.1,
	answered: 1.05,
	stale: 0.85,
	superseded: 0.6,
};

async function rank(
	scope: WorkspaceScope,
	query: string,
	conditions: SQL | undefined,
	limit: number,
) {
	const [keyword, semantic] = await Promise.all([
		keywordCandidates(scope, query, conditions, limit * 2),
		vectorCandidates(scope, query, Math.min(100, limit * 3)),
	]);
	const fused = new Map<NodeId, number>();
	for (const list of [keyword, semantic ?? []])
		for (const [index, id] of list.entries())
			fused.set(id, (fused.get(id) ?? 0) + 1 / (60 + index));
	if (!fused.size) return { ranked: [], semantic: semantic !== null };
	const rows = await scope.db
		.select({ id: node.id, status: node.status, weight: node.weight })
		.from(node)
		.where(
			and(
				sql`${node.id} in (select value from json_each(${JSON.stringify([...fused.keys()])}))`,
				readableNode(scope.workspace),
				conditions,
			),
		);
	const ranked = rows
		.map((row) => ({
			id: row.id,
			score:
				(fused.get(row.id) ?? 0) *
				(statusFactor[row.status ?? ""] ?? 1) *
				(1 + 0.15 * Math.log1p(row.weight)),
		}))
		.sort((a, b) => b.score - a.score)
		.slice(0, limit);
	return { ranked, semantic: semantic !== null };
}

export async function search(
	scope: WorkspaceScope,
	input: OntologySearchInput,
) {
	const conditions = filterConditions(input);
	if (input.query) {
		const { ranked, semantic } = await rank(
			scope,
			input.query,
			conditions,
			pageSize,
		);
		return {
			nodes: await hydrate(
				scope,
				ranked.map((item) => item.id),
			),
			before: null,
			semantic,
		};
	}
	const rows = await scope.db
		.select({ id: node.id })
		.from(node)
		.where(
			and(
				readableNode(scope.workspace),
				conditions,
				input.before
					? sql`(${node.createdAt}, ${node.id}) < (select created_at, id from ${node} where id = ${input.before})`
					: undefined,
			),
		)
		.orderBy(desc(node.createdAt), desc(node.id))
		.limit(pageSize + 1);
	const page = rows.slice(0, pageSize).map((row) => row.id);
	return {
		nodes: await hydrate(scope, page),
		before: rows.length > pageSize ? (page.at(-1) ?? null) : null,
		semantic: false,
	};
}

async function requireNode(scope: WorkspaceScope, nodeId: NodeId) {
	const [item] = await hydrate(
		scope,
		(
			await scope.db
				.select({ id: node.id })
				.from(node)
				.where(and(eq(node.id, nodeId), readableNode(scope.workspace)))
		).map((row) => row.id),
	);
	if (!item) throw appError("NODE_NOT_FOUND", 404, "Knowledge unavailable.");
	return item;
}

async function visibleLinks(scope: WorkspaceScope, nodeId: NodeId) {
	const rows = await scope.db
		.select({
			from: link.fromId,
			to: link.toId,
			type: link.type,
			origin: link.origin,
			confidence: link.confidence,
		})
		.from(link)
		.innerJoin(
			node,
			sql`${node.id} = case when ${link.fromId} = ${nodeId} then ${link.toId} else ${link.fromId} end`,
		)
		.where(
			and(
				or(eq(link.fromId, nodeId), eq(link.toId, nodeId)),
				eq(link.state, "active"),
				readableNode(scope.workspace),
			),
		)
		.orderBy(desc(link.confidence), desc(link.createdAt))
		.limit(60);
	return rows satisfies OntologyLink[];
}

export async function neighborhood(
	scope: WorkspaceScope,
	nodeId: NodeId,
): Promise<OntologyNeighborhood> {
	const [center, links] = await Promise.all([
		requireNode(scope, nodeId),
		visibleLinks(scope, nodeId),
	]);
	const others = [
		...new Set(links.map((l) => (l.from === nodeId ? l.to : l.from))),
	];
	return { node: center, neighbors: await hydrate(scope, others), links };
}

export async function triage(
	scope: WorkspaceScope,
	nodeId: NodeId,
): Promise<OntologyTriage> {
	const [center, links] = await Promise.all([
		requireNode(scope, nodeId),
		visibleLinks(scope, nodeId),
	]);
	const related = new Map<NodeId, Omit<RelatedNode, "node"> & { id: NodeId }>();
	for (const item of links) {
		if (item.type === "attaches") continue;
		const incoming = item.to === nodeId;
		const id = incoming ? item.from : item.to;
		if (!related.has(id))
			related.set(id, {
				id,
				relation: item.type,
				incoming,
				confidence: item.confidence,
			});
	}
	if (related.size < 8 && center.text.trim()) {
		const { ranked } = await rank(
			scope,
			center.text.slice(0, 200),
			ne(node.threadId, center.threadId),
			8,
		);
		const top = ranked[0]?.score ?? 1;
		for (const item of ranked)
			if (item.id !== nodeId && !related.has(item.id))
				related.set(item.id, {
					id: item.id,
					relation: "similar",
					incoming: false,
					confidence: Math.round((item.score / top) * 100) / 100,
				});
	}
	const items = [...related.values()].slice(0, 12);
	const nodes = new Map(
		(
			await hydrate(
				scope,
				items.map((item) => item.id),
			)
		).map((item) => [item.id, item]),
	);
	const result = items.flatMap(({ id, ...rest }) => {
		const item = nodes.get(id);
		return item ? [{ node: item, ...rest }] : [];
	});
	const people = new Map<
		string,
		{ person: OntologyNode["author"]; n: number }
	>();
	for (const { node: item, relation, incoming } of result) {
		if (item.author.id === center.author.id || item.author.memberId === null)
			continue;
		const weight =
			(incoming && (relation === "answers" || relation === "resolves")) ||
			item.status === "decision"
				? 3
				: 1;
		const entry = people.get(item.author.id) ?? { person: item.author, n: 0 };
		entry.n += weight;
		people.set(item.author.id, entry);
	}
	return {
		node: center,
		related: result,
		people: [...people.values()]
			.sort((a, b) => b.n - a.n)
			.slice(0, 5)
			.map((entry) => entry.person),
	};
}

// A source qualifies for an audience channel when everyone who can read the
// channel can also read the source. Grants are compared conservatively.
async function audienceCondition(
	scope: WorkspaceScope,
	audienceChannelId: ChannelId,
) {
	const channel = await scope.db
		.select({ restricted: organizationChannel.restricted })
		.from(organizationChannel)
		.where(
			and(
				eq(organizationChannel.id, audienceChannelId),
				visibleChannel(scope.workspace),
			),
		)
		.get();
	if (!channel) throw appError("CHANNEL_NOT_FOUND", 404, "Channel not found.");
	if (!channel.restricted)
		return inArray(
			node.channelId,
			sql`(select ${organizationChannel.id} from ${organizationChannel} where ${organizationChannel.restricted} = 0)`,
		);
	return inArray(
		node.channelId,
		sql`(
			select source.id from ${organizationChannel} source
			where source.restricted = 0 or source.id = ${audienceChannelId}
				or not exists (
					select 1 from ${channelMember} reader
					where reader.channel_id = ${audienceChannelId}
						and reader.member_id not in (
							select granted.member_id from ${channelMember} granted
							where granted.channel_id = source.id
						)
				)
		)`,
	);
}

export async function context(
	scope: WorkspaceScope,
	input: {
		question: string;
		audienceChannelId?: ChannelId;
		limit?: number;
	},
): Promise<OntologyContext> {
	const limit = input.limit ?? 8;
	const audience = input.audienceChannelId
		? await audienceCondition(scope, input.audienceChannelId)
		: undefined;
	const { ranked, semantic } = await rank(
		scope,
		input.question,
		audience,
		limit,
	);
	const ids = ranked.map((item) => item.id);
	const [nodes, superseding] = await Promise.all([
		hydrate(scope, ids),
		ids.length
			? scope.db
					.select({ target: link.toId, by: link.fromId })
					.from(link)
					.innerJoin(node, eq(node.id, link.fromId))
					.where(
						and(
							eq(link.type, "supersedes"),
							eq(link.state, "active"),
							sql`${link.toId} in (select value from json_each(${JSON.stringify(ids)}))`,
							readableNode(scope.workspace),
							audience,
						),
					)
			: [],
	]);
	const threadIds = [...new Set(nodes.map((item) => item.threadId))];
	const threadRows = threadIds.length
		? await scope.db
				.select({ id: node.id, threadId: node.threadId })
				.from(node)
				.where(
					and(
						sql`${node.threadId} in (select value from json_each(${JSON.stringify(threadIds)}))`,
						ne(node.kind, "artifact"),
						readableNode(scope.workspace),
						audience,
					),
				)
				.orderBy(node.createdAt)
		: [];
	const threadNodes = new Map(
		(
			await hydrate(
				scope,
				threadRows.map((row) => row.id),
			)
		).map((item) => [item.id, item]),
	);
	const scores = new Map(ranked.map((item) => [item.id, item.score]));
	return {
		question: input.question,
		semantic,
		items: nodes.map((item) => ({
			node: item,
			score: scores.get(item.id) ?? 0,
			supersededBy:
				superseding.find((row) => row.target === item.id)?.by ?? null,
			thread: threadRows
				.filter((row) => row.threadId === item.threadId && row.id !== item.id)
				.slice(-6)
				.flatMap((row) => {
					const entry = threadNodes.get(row.id);
					return entry ? [entry] : [];
				}),
		})),
	};
}

export async function catchUp(scope: WorkspaceScope) {
	const { db, workspace } = scope;
	const [seen, me] = await Promise.all([
		db
			.select({ seenAt: readState.seenAt })
			.from(readState)
			.where(eq(readState.memberId, workspace.memberId))
			.get(),
		personFor(scope),
	]);
	const now = Date.now();
	const since = seen?.seenAt ?? new Date(now - 7 * day);
	const readable = readableNode(workspace);
	const notMine = me ? ne(node.authorId, me) : undefined;
	const select = (where: SQL | undefined, limit: number) =>
		db
			.select({ id: node.id })
			.from(node)
			.where(and(readable, notMine, ne(node.kind, "artifact"), where))
			.orderBy(desc(node.createdAt))
			.limit(limit);
	const [forYou, openQuestions, decisions] = await Promise.all([
		me
			? select(
					and(
						sql`${node.createdAt} > ${since.getTime()}`,
						or(
							sql`exists (select 1 from ${nodeMention} where ${nodeMention.nodeId} = ${node.id} and ${nodeMention.personId} = ${me})`,
							sql`${node.threadId} in (select mine.thread_id from ${node} mine where mine.author_id = ${me})`,
							sql`exists (select 1 from ${link} join ${node} mine on mine.id = ${link.toId}
								where ${link.fromId} = ${node.id} and mine.author_id = ${me}
									and ${link.type} in ('answers', 'resolves', 'follows_up', 'contradicts'))`,
						),
					),
					20,
				)
			: [],
		select(
			and(
				eq(node.status, "open_question"),
				sql`${node.createdAt} > ${now - 14 * day}`,
			),
			10,
		),
		select(
			and(
				eq(node.status, "decision"),
				sql`${node.createdAt} > ${since.getTime()}`,
			),
			10,
		),
	]);
	const [a, b, c] = await Promise.all(
		[forYou, openQuestions, decisions].map((rows) =>
			hydrate(
				scope,
				rows.map((row) => row.id),
			),
		),
	);
	return { since, forYou: a ?? [], openQuestions: b ?? [], decisions: c ?? [] };
}

export async function markSeen(scope: WorkspaceScope) {
	await scope.db
		.insert(readState)
		.values({ memberId: scope.workspace.memberId, seenAt: new Date() })
		.onConflictDoUpdate({
			target: readState.memberId,
			set: { seenAt: new Date() },
		});
}
