import type { ChannelId } from "@townsqr/contract/model";
import type {
	NodeId,
	OntologyConnections,
	OntologyContext,
	OntologyFilters,
	OntologyNode,
	OntologySearchInput,
	RelatedNode,
} from "@townsqr/contract/ontology";
import { plainText } from "@townsqr/contract/rich-text";
import { and, desc, eq, inArray, ne, or, type SQL, sql } from "drizzle-orm";
import { getEnv } from "#/core/env.ts";
import { appError } from "#/core/errors.ts";
import {
	channelMember,
	link,
	node,
	nodeChunk,
	nodeMention,
	organizationChannel,
	readState,
} from "#/db/schema/workspace.ts";
import type { WorkspaceScope } from "#/engine/scope.ts";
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
const relatedLimit = 8;
const candidateLimit = 50;
const textSimilarity = 0.6;
const mediaSimilarity = 0.7;
const keywordOverlap = 0.15;
const minOverlapWords = 3;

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
	);
}

function searchWords(text: string) {
	const words = text
		.split(/\s+/u)
		.map((word) => word.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{M}\p{N}]+$/gu, ""))
		.filter((word) => [...word].length >= 3);
	return [...new Set(words)];
}

function matchAny(words: string[]) {
	return words.map((word) => `"${word.replaceAll('"', '""')}"`).join(" OR ");
}

async function keywordCandidates(
	scope: WorkspaceScope,
	query: string,
	conditions: SQL | undefined,
	limit: number,
) {
	const expression = matchAny(searchWords(query).slice(0, 12));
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
		order by bm25(node_fts), ${node.createdAt} desc limit ${limit}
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

// Reciprocal rank fusion, tilted toward discussed messages. The recency factor
// is smaller than one rank step, so age settles near-ties and nothing more.
async function fuse(
	scope: WorkspaceScope,
	lists: NodeId[][],
	conditions: SQL | undefined,
) {
	const fused = new Map<NodeId, number>();
	for (const list of lists)
		for (const [index, id] of list.entries())
			fused.set(id, (fused.get(id) ?? 0) + 1 / (60 + index));
	if (!fused.size) return [];
	const rows = await scope.db
		.select({
			id: node.id,
			threadId: node.threadId,
			weight: node.weight,
			createdAt: node.createdAt,
		})
		.from(node)
		.where(
			and(
				sql`${node.id} in (select value from json_each(${JSON.stringify([...fused.keys()])}))`,
				readableNode(scope.workspace),
				conditions,
			),
		);
	const now = Date.now();
	return rows
		.map(({ id, threadId, weight, createdAt }) => ({
			id,
			threadId,
			score:
				(fused.get(id) ?? 0) *
				(1 + 0.15 * Math.log1p(weight)) *
				(1 + 0.015 * 2 ** ((createdAt.getTime() - now) / (30 * day))),
		}))
		.sort((a, b) => b.score - a.score);
}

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
	const ranked = await fuse(scope, [keyword, semantic ?? []], conditions);
	return { ranked: ranked.slice(0, limit), semantic: semantic !== null };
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

async function linkedNodes(scope: WorkspaceScope, nodeId: NodeId) {
	const rows = await scope.db
		.select({ id: node.id, relation: link.type, to: link.toId })
		.from(link)
		.innerJoin(
			node,
			sql`${node.id} = case when ${link.fromId} = ${nodeId} then ${link.toId} else ${link.fromId} end`,
		)
		.where(
			and(
				or(eq(link.fromId, nodeId), eq(link.toId, nodeId)),
				readableNode(scope.workspace),
			),
		)
		.orderBy(desc(link.createdAt))
		.limit(60);
	return rows.map(({ id, relation, to }) => ({
		id,
		relation,
		incoming: to === nodeId,
	}));
}

// A message's own BM25 score is the best its words can do, so another message's
// share of it says how much of the distinctive wording they have in common.
async function sharedWording(scope: WorkspaceScope, center: OntologyNode) {
	const text = center.mentions.reduce(
		(body, person) => body.replaceAll(`@${person.name}`, " "),
		plainText(center.text),
	);
	const words = searchWords(text)
		.filter((word) => [...word].length >= 4)
		.sort((a, b) => b.length - a.length)
		.slice(0, 24);
	if (words.length < minOverlapWords) return [];
	const expression = matchAny(words);
	const readable = readableNode(scope.workspace);
	const rows = await scope.db.all<{ id: NodeId }>(sql`
		with own as (
			select bm25(node_fts) as score from node_fts
			where node_fts match ${expression}
				and rowid = (select ${node.ftsId} from ${node} where ${node.id} = ${center.id})
		)
		select ${node.id} as id from node_fts
		join ${node} on ${node.ftsId} = node_fts.rowid
		where node_fts match ${expression}
			and ${node.threadId} <> ${center.threadId}
			and bm25(node_fts) <= (select score from own) * ${keywordOverlap}
			${readable ? sql`and ${readable}` : sql``}
		order by bm25(node_fts), ${node.createdAt} desc limit ${candidateLimit}
	`);
	return rows.map((row) => row.id);
}

async function sharedMeaning(
	scope: WorkspaceScope,
	center: OntologyNode,
	minimum: number,
) {
	const vectors = vectorStore(getEnv());
	const chunk = await scope.db
		.select({ id: nodeChunk.vectorId })
		.from(nodeChunk)
		.where(eq(nodeChunk.nodeId, center.id))
		.orderBy(nodeChunk.vectorId)
		.get();
	if (!vectors || !chunk) return [];
	try {
		const [values, channelIds] = await Promise.all([
			vectors.valuesOf(chunk.id),
			readableChannelIds(scope),
		]);
		if (!values) return [];
		const matches = await vectors.query(scope.workspace.id, values, {
			topK: candidateLimit,
			channelIds,
		});
		return matches
			.filter((match) => match.score >= minimum)
			.sort((a, b) => b.score - a.score)
			.map((match) => match.nodeId);
	} catch (error) {
		console.warn("Semantic relations failed", error);
		return [];
	}
}

// Replies already connect a thread, so this looks for other conversations and
// takes the closest message from each.
async function relatedElsewhere(scope: WorkspaceScope, center: OntologyNode) {
	const media = /^(image|video)\//.test(center.attachment?.preview ?? "");
	const lists = await Promise.all([
		media ? [] : sharedWording(scope, center),
		sharedMeaning(scope, center, media ? mediaSimilarity : textSimilarity),
	]);
	const ranked = await fuse(scope, lists, ne(node.threadId, center.threadId));
	const threads = new Map<string, NodeId>();
	for (const { id, threadId } of ranked)
		if (!threads.has(threadId)) threads.set(threadId, id);
	return [...threads.values()].slice(0, relatedLimit);
}

function peopleIn(related: RelatedNode[], center: OntologyNode) {
	const people = new Map<
		string,
		{ person: OntologyNode["author"]; n: number }
	>();
	for (const { node: item } of related) {
		if (item.author.id === center.author.id || item.author.memberId === null)
			continue;
		const entry = people.get(item.author.id) ?? { person: item.author, n: 0 };
		entry.n += 1;
		people.set(item.author.id, entry);
	}
	return [...people.values()]
		.sort((a, b) => b.n - a.n)
		.slice(0, 5)
		.map((entry) => entry.person);
}

export async function connections(
	scope: WorkspaceScope,
	nodeId: NodeId,
): Promise<OntologyConnections> {
	const center = await requireNode(scope, nodeId);
	const [linked, elsewhere] = await Promise.all([
		linkedNodes(scope, nodeId),
		relatedElsewhere(scope, center),
	]);
	const pick = (relation: RelatedNode["relation"], incoming?: boolean) =>
		linked.filter(
			(item) =>
				item.relation === relation &&
				(incoming === undefined || item.incoming === incoming),
		);
	const ordered = [
		...pick("links_to"),
		...pick("reply_to", false),
		...elsewhere.map((id) => ({
			id,
			relation: "related" as const,
			incoming: false,
		})),
		...pick("reply_to", true),
		...pick("attaches"),
	];
	const items = ordered.filter(
		(item, i) => ordered.findIndex((other) => other.id === item.id) === i,
	);
	const nodes = new Map(
		(
			await hydrate(
				scope,
				items.map((item) => item.id),
			)
		).map((item) => [item.id, item]),
	);
	const related = items.flatMap(({ id, relation, incoming }) => {
		const item = nodes.get(id);
		return item ? [{ node: item, relation, incoming }] : [];
	});
	return { node: center, related, people: peopleIn(related, center) };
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
	const nodes = await hydrate(scope, ids);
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
	const since = seen?.seenAt ?? new Date(Date.now() - 7 * day);
	const rows = me
		? await db
				.select({ id: node.id })
				.from(node)
				.where(
					and(
						readableNode(workspace),
						ne(node.authorId, me),
						ne(node.kind, "artifact"),
						sql`${node.createdAt} > ${since.getTime()}`,
						or(
							sql`exists (select 1 from ${nodeMention} where ${nodeMention.nodeId} = ${node.id} and ${nodeMention.personId} = ${me})`,
							sql`${node.threadId} in (select mine.thread_id from ${node} mine where mine.author_id = ${me})`,
							sql`exists (select 1 from ${link} join ${node} mine on mine.id = ${link.toId}
								where ${link.fromId} = ${node.id} and mine.author_id = ${me}
									and ${link.type} = 'links_to')`,
						),
					),
				)
				.orderBy(desc(node.createdAt))
				.limit(20)
		: [];
	return {
		since,
		forYou: await hydrate(
			scope,
			rows.map((row) => row.id),
		),
	};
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
