import type { PostId } from "@townsqr/contract/model";
import type {
	DerivedLinkType,
	NodeId,
	SpeechAct,
} from "@townsqr/contract/ontology";
import { and, eq, inArray, lt, ne, notInArray, sql } from "drizzle-orm";
import { bindWorkspace } from "#/db/index.ts";
import {
	link,
	node,
	nodeChunk,
	post,
	workspaceIdentity,
} from "#/db/schema/workspace.ts";
import type { AppEnv } from "#/server/env.ts";
import { statement, type WorkspaceDb } from "./materialize.ts";
import {
	type Candidate,
	type Embedder,
	embedder,
	heuristicAct,
	type Labeler,
	labeler,
	labelModel,
	type VectorStore,
	vectorId,
	vectorModel,
	vectorStore,
} from "./models.ts";

export type Placement = { organizationId: string; binding: string };

const day = 24 * 60 * 60 * 1000;
export const staleAfter = 14 * day;
const chunkSize = 4000;
const maxMediaBytes = 10 * 1024 * 1024;
const relateThreshold = 0.5;
const similarThreshold = 0.8;
const mediaSimilarThreshold = 0.7;

export async function openPlacement(env: AppEnv, placement: Placement) {
	const db = bindWorkspace(env, placement.binding);
	const identity = await db
		.select({ organizationId: workspaceIdentity.organizationId })
		.from(workspaceIdentity)
		.get();
	return identity?.organizationId === placement.organizationId ? db : null;
}

function chunks(text: string) {
	const trimmed = text.trim();
	if (!trimmed) return [];
	const parts: string[] = [];
	for (let i = 0; i < trimmed.length; i += chunkSize - 200)
		parts.push(trimmed.slice(i, i + chunkSize));
	return parts;
}

type Row = {
	id: NodeId;
	postId: PostId;
	kind: string;
	modality: string;
	text: string;
	channelId: string;
	authorId: string;
	createdAt: Date;
};

type Derived = { id: NodeId; type: DerivedLinkType; confidence: number };

type Services = {
	embed: Embedder | null;
	vectors: VectorStore | null;
	label: Labeler | null;
};

async function storeVectors(
	db: WorkspaceDb,
	services: Services,
	placement: Placement,
	row: Row,
	values: number[][],
) {
	const { vectors } = services;
	if (!vectors) return;
	const ids = values.map((_, i) => vectorId(row.id, i));
	await vectors.upsert(
		placement.organizationId,
		values.map((v, i) => ({
			id: ids[i] ?? vectorId(row.id, i),
			values: v,
			channelId: row.channelId,
		})),
	);
	const stale = await db
		.select({ id: nodeChunk.vectorId })
		.from(nodeChunk)
		.where(
			and(
				eq(nodeChunk.nodeId, row.id),
				ids.length ? notInArray(nodeChunk.vectorId, ids) : undefined,
			),
		);
	if (stale.length) await vectors.remove(stale.map((s) => s.id));
	await db.batch([
		db.delete(nodeChunk).where(eq(nodeChunk.nodeId, row.id)),
		...ids.map((id) =>
			db
				.insert(nodeChunk)
				.values({ vectorId: id, nodeId: row.id, model: vectorModel }),
		),
	]);
}

async function candidatesFor(
	db: WorkspaceDb,
	row: Row,
	neighborIds: NodeId[],
	parentId: NodeId | undefined,
) {
	const ids = [...new Set([...(parentId ? [parentId] : []), ...neighborIds])];
	if (!ids.length) return [];
	const rows = await db
		.select({
			id: node.id,
			text: node.text,
			act: node.act,
			authorId: node.authorId,
		})
		.from(node)
		.where(
			and(
				inArray(node.id, ids),
				ne(node.id, row.id),
				inArray(node.kind, ["post", "reply"]),
				sql`(${node.createdAt}, ${node.id}) <= (${row.createdAt.getTime()}, ${row.id})`,
			),
		);
	return ids.flatMap((id) => rows.filter((r) => r.id === id));
}

async function parentOf(db: WorkspaceDb, id: NodeId) {
	const row = await db
		.select({ id: link.toId })
		.from(link)
		.where(and(eq(link.fromId, id), eq(link.type, "reply_to")))
		.get();
	return row?.id;
}

async function analyzeText(
	db: WorkspaceDb,
	services: Services,
	placement: Placement,
	row: Row,
): Promise<{ act: SpeechAct; links: Derived[] }> {
	const parts = chunks(row.text);
	const { embed, vectors, label } = services;
	let neighbors: { nodeId: NodeId; score: number }[] = [];
	if (embed && vectors && parts.length) {
		const values = await embed.documents(parts);
		await storeVectors(db, services, placement, row, values);
		const first = values[0];
		if (first)
			neighbors = (
				await vectors.query(placement.organizationId, first, { topK: 12 })
			).filter((match) => match.nodeId !== row.id);
	}
	const parentId = await parentOf(db, row.id);
	const scores = new Map(neighbors.map((n) => [n.nodeId, n.score]));
	const candidates = await candidatesFor(
		db,
		row,
		neighbors
			.filter((n) => n.score >= relateThreshold)
			.slice(0, 6)
			.map((n) => n.nodeId),
		parentId,
	);
	if (label && parts.length) {
		try {
			return await label(
				row.text,
				candidates.map(({ id, text }): Candidate => ({ id, text })),
			);
		} catch (error) {
			console.warn("Labeling failed, using heuristics", row.id, error);
		}
	}
	const links: Derived[] = [];
	for (const candidate of candidates) {
		const score = scores.get(candidate.id) ?? 0;
		if (
			candidate.id === parentId &&
			candidate.act === "question" &&
			candidate.authorId !== row.authorId
		)
			links.push({ id: candidate.id, type: "answers", confidence: 0.5 });
		else if (score >= similarThreshold)
			links.push({ id: candidate.id, type: "similar", confidence: score });
	}
	return { act: heuristicAct(row.text), links };
}

async function analyzeMedia(
	env: AppEnv,
	db: WorkspaceDb,
	services: Services,
	placement: Placement,
	row: Row,
): Promise<Derived[]> {
	const { embed, vectors } = services;
	const bucket = env.ATTACHMENTS;
	if (!embed || !vectors || !bucket) return [];
	if (row.modality !== "image" && row.modality !== "video") return [];
	const object = await bucket.get(`${placement.organizationId}/${row.id}`);
	if (!object || object.size > maxMediaBytes) return [];
	const owner = await db
		.select({ attachments: post.attachments })
		.from(post)
		.where(eq(post.id, row.postId))
		.get();
	const type = owner?.attachments.find((file) => file.id === row.id)?.preview;
	if (!type) return [];
	const bytes = new Uint8Array(await object.arrayBuffer());
	const vector = await embed.media({
		type: row.modality,
		dataUri: `data:${type};base64,${Buffer.from(bytes).toString("base64")}`,
	});
	await storeVectors(db, services, placement, row, [vector]);
	const matches = await vectors.query(placement.organizationId, vector, {
		topK: 6,
	});
	return matches
		.filter((m) => m.nodeId !== row.id && m.score >= mediaSimilarThreshold)
		.map((m) => ({ id: m.nodeId, type: "similar", confidence: m.score }));
}

async function saveLinks(
	db: WorkspaceDb,
	row: Row,
	links: Derived[],
	model: string,
) {
	const kept = links.filter((l) => l.id !== row.id && l.confidence >= 0.5);
	const now = new Date();
	await db.$client.batch([
		statement(
			db,
			db
				.delete(link)
				.where(
					and(
						eq(link.fromId, row.id),
						eq(link.origin, "derived"),
						kept.length
							? sql`(${link.toId}, ${link.type}) not in (select value ->> 'id', value ->> 'type' from json_each(${JSON.stringify(kept)}))`
							: undefined,
					),
				),
		),
		statement(
			db,
			sql`
			insert into ${link} (from_id, to_id, type, origin, confidence, model, state, created_at, confirmed_at)
			select ${row.id}, value ->> 'id', value ->> 'type', 'derived', value ->> 'confidence', ${model}, 'active', ${now.getTime()}, ${now.getTime()}
			from json_each(${JSON.stringify(kept)})
			where exists (select 1 from ${node} where ${node.id} = value ->> 'id')
			on conflict (from_id, to_id, type) do update set
				confidence = excluded.confidence, model = excluded.model,
				state = 'active', confirmed_at = excluded.confirmed_at
		`,
		),
	]);
	return kept.map((l) => l.id);
}

export function refreshStatus(db: WorkspaceDb, ids: readonly NodeId[]) {
	const staleBefore = Date.now() - staleAfter;
	const linked = (types: string) =>
		sql`exists (select 1 from ${link} l where l.to_id = ${node.id} and l.state = 'active' and l.type in (${sql.raw(types)}))`;
	return db
		.update(node)
		.set({
			status: sql`case
				when ${node.act} = 'decision' and ${linked("'supersedes'")} then 'superseded'
				when ${node.act} = 'decision' then 'decision'
				when ${node.act} = 'question' and ${linked("'answers', 'resolves'")} then 'answered'
				when ${node.act} = 'question' and ${linked("'duplicates'")} then 'answered'
				when ${node.act} = 'question' and ${node.createdAt} < ${staleBefore} then 'stale'
				when ${node.act} = 'question' then 'open_question'
				else null
			end`,
		})
		.where(
			sql`${node.id} in (select value from json_each(${JSON.stringify(ids)}))`,
		);
}

export async function ingest(
	env: AppEnv,
	placement: Placement,
	nodeIds: readonly NodeId[],
) {
	if (!nodeIds.length) return;
	const db = await openPlacement(env, placement);
	if (!db) return;
	const services: Services = {
		embed: embedder(env),
		vectors: vectorStore(env),
		label: labeler(env),
	};
	const rows = await db
		.select({
			id: node.id,
			postId: node.postId,
			kind: node.kind,
			modality: node.modality,
			text: node.text,
			channelId: node.channelId,
			authorId: node.authorId,
			createdAt: node.createdAt,
		})
		.from(node)
		.where(inArray(node.id, [...nodeIds]))
		.orderBy(node.createdAt);
	for (const row of rows) {
		await db
			.update(node)
			.set({ attempts: sql`${node.attempts} + 1` })
			.where(eq(node.id, row.id));
		try {
			let act: SpeechAct = "info";
			let links: Derived[] = [];
			let model = "heuristic";
			if (row.kind === "post" || row.kind === "reply") {
				const result = await analyzeText(db, services, placement, row);
				act = result.act;
				links = result.links;
				if (services.label) model = labelModel;
			} else if (row.kind === "artifact") {
				links = await analyzeMedia(env, db, services, placement, row);
				model = vectorModel;
			}
			const targets = await saveLinks(db, row, links, model);
			await db
				.update(node)
				.set({ act, indexState: "indexed" })
				.where(eq(node.id, row.id));
			await refreshStatus(db, [row.id, ...targets]);
		} catch (error) {
			console.warn("Knowledge ingest failed", row.id, error);
			await db
				.update(node)
				.set({ indexState: "failed" })
				.where(eq(node.id, row.id));
		}
	}
}

export async function purgeVectors(env: AppEnv, db: WorkspaceDb, limit = 500) {
	const orphans = await db
		.select({ id: nodeChunk.vectorId })
		.from(nodeChunk)
		.where(sql`${nodeChunk.nodeId} not in (select ${node.id} from ${node})`)
		.limit(limit);
	if (!orphans.length) return 0;
	const ids = orphans.map((o) => o.id);
	await vectorStore(env)?.remove(ids);
	await db.delete(nodeChunk).where(inArray(nodeChunk.vectorId, ids));
	return ids.length;
}

export function decayLinks(db: WorkspaceDb) {
	return db
		.update(link)
		.set({ state: "decayed" })
		.where(
			and(
				eq(link.origin, "derived"),
				eq(link.state, "active"),
				lt(link.confidence, 0.6),
				lt(link.confirmedAt, new Date(Date.now() - 30 * day)),
			),
		);
}
