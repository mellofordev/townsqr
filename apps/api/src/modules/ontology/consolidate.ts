import type { NodeId } from "@townsqr/contract/ontology";
import { and, eq, inArray, lt, or, sql } from "drizzle-orm";
import type { AppEnv } from "#/core/env.ts";
import type { WorkspaceDb } from "#/db/client.ts";
import { getCoreDb } from "#/db/client.ts";
import { organization } from "#/db/schema/core.ts";
import { link, node, post } from "#/db/schema/workspace.ts";
import {
	decayLinks,
	ingest,
	openPlacement,
	type Placement,
	purgeVectors,
	refreshStatus,
	staleAfter,
} from "./ingest.ts";
import { mentionedUsers, nodeIdsFor, nodeStatements } from "./materialize.ts";
import { enqueue } from "./queue.ts";

const batchSize = 100;
const day = 24 * 60 * 60 * 1000;

async function adoptPosts(env: AppEnv, db: WorkspaceDb, placement: Placement) {
	const sources = await db
		.select({
			id: post.id,
			authorId: post.authorId,
			body: post.body,
			mentions: post.mentions,
		})
		.from(post)
		.where(
			and(
				sql`${post.authorId} <> ''`,
				sql`not exists (select 1 from ${node} where ${node.id} = ${post.id})`,
			),
		)
		.orderBy(post.id)
		.limit(batchSize);
	if (!sources.length) return [];
	const users = await mentionedUsers(
		getCoreDb(env),
		placement.organizationId,
		sources,
	);
	await db.$client.batch(nodeStatements(db, sources, users));
	return nodeIdsFor(
		db,
		sources.map((s) => s.id),
	);
}

async function retryable(db: WorkspaceDb) {
	const rows = await db
		.select({ id: node.id })
		.from(node)
		.where(
			or(
				and(
					eq(node.indexState, "pending"),
					lt(node.attempts, 5),
					lt(node.createdAt, new Date(Date.now() - 2 * 60 * 1000)),
				),
				and(eq(node.indexState, "failed"), lt(node.attempts, 3)),
			),
		)
		.limit(batchSize);
	return rows.map((row) => row.id);
}

function refreshWeights(db: WorkspaceDb) {
	return db
		.update(node)
		.set({
			weight: sql`
				(select count(*) from ${post} r where r.parent_id = ${node.postId})
				+ (select count(*) from reaction x where x.post_id = ${node.postId})
				+ (select count(*) from link l where l.to_id = ${node.id}
					and l.origin = 'derived' and l.state = 'active' and l.type <> 'similar')`,
		})
		.where(
			and(
				inArray(node.kind, ["post", "reply"]),
				sql`${node.createdAt} > ${Date.now() - 30 * day}`,
			),
		);
}

export async function consolidateWorkspace(env: AppEnv, placement: Placement) {
	const db = await openPlacement(env, placement);
	if (!db) return;
	const adopted = await adoptPosts(env, db, placement);
	const retry = await retryable(db);
	const work: NodeId[] = [...new Set([...adopted, ...retry])];
	if (env.KNOWLEDGE_QUEUE) await enqueue(env, placement, work);
	else await ingest(env, placement, work);
	const decayed = await decayLinks(db).returning({ id: link.toId });
	const aging = await db
		.select({ id: node.id })
		.from(node)
		.where(
			and(
				eq(node.status, "open_question"),
				lt(node.createdAt, new Date(Date.now() - staleAfter)),
			),
		)
		.limit(500);
	const recheck = [...decayed, ...aging].map((row) => row.id);
	if (recheck.length) await refreshStatus(db, [...new Set(recheck)]);
	await refreshWeights(db);
	await purgeVectors(env, db);
}

export async function consolidate(env: AppEnv) {
	const workspaces = await getCoreDb(env)
		.select({ id: organization.id, binding: organization.databaseBinding })
		.from(organization)
		.where(eq(organization.state, "active"));
	for (const workspace of workspaces) {
		try {
			await consolidateWorkspace(env, {
				organizationId: workspace.id,
				binding: workspace.binding,
			});
		} catch (error) {
			console.warn("Knowledge consolidation failed", workspace.id, error);
		}
	}
}
