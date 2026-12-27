import type { NodeId } from "@townsqr/contract/ontology";
import { plainText } from "@townsqr/contract/rich-text";
import { and, eq, inArray, notInArray, sql } from "drizzle-orm";
import type { AppEnv } from "#/core/env.ts";
import { node, nodeChunk, post } from "#/db/schema/workspace.ts";
import type { WorkspaceDb } from "#/engine/storage.ts";
import {
	type Embedder,
	embedder,
	type VectorStore,
	vectorId,
	vectorModel,
	vectorStore,
} from "./models.ts";

const chunkSize = 4000;
const maxTitleLength = 200;
const maxMediaBytes = 10 * 1024 * 1024;

function chunks(text: string) {
	const trimmed = text.trim();
	if (!trimmed) return [];
	const parts: string[] = [];
	for (let i = 0; i < trimmed.length; i += chunkSize - 200)
		parts.push(trimmed.slice(i, i + chunkSize));
	return parts;
}

type Row = Pick<
	typeof node.$inferSelect,
	"id" | "postId" | "threadId" | "kind" | "modality" | "text" | "channelId"
>;

async function storeVectors(
	db: WorkspaceDb,
	vectors: VectorStore,
	organizationId: string,
	row: Row,
	values: number[][],
) {
	const items = values.map((v, i) => ({
		id: vectorId(row.id, i),
		values: v,
		channelId: row.channelId,
	}));
	const ids = items.map((item) => item.id);
	await vectors.upsert(organizationId, items);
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
	db.transaction(() => {
		db.delete(nodeChunk).where(eq(nodeChunk.nodeId, row.id)).run();
		for (const id of ids)
			db.insert(nodeChunk)
				.values({ vectorId: id, nodeId: row.id, model: vectorModel })
				.run();
	});
}

// "Yes, Frankfurt" means little alone, so a reply is embedded under the
// message that opened its thread.
async function embedText(db: WorkspaceDb, embed: Embedder, row: Row) {
	const parts = chunks(row.text);
	if (row.kind !== "reply") return embed.documents(parts);
	const root = await db
		.select({ text: node.text })
		.from(node)
		.where(sql`${node.id} = ${row.threadId}`)
		.get();
	const title = plainText(root?.text ?? "")
		.replace(/\s+/g, " ")
		.slice(0, maxTitleLength);
	return embed.documents(parts, title || undefined);
}

async function embedMedia(
	env: AppEnv,
	db: WorkspaceDb,
	embed: Embedder,
	organizationId: string,
	row: Row,
) {
	if (row.modality !== "image" && row.modality !== "video") return null;
	const object = await env.ATTACHMENTS?.get(`${organizationId}/${row.id}`);
	if (!object || object.size > maxMediaBytes) return null;
	const owner = await db
		.select({ attachments: post.attachments })
		.from(post)
		.where(eq(post.id, row.postId))
		.get();
	const type = owner?.attachments.find((file) => file.id === row.id)?.preview;
	if (!type) return null;
	const bytes = Buffer.from(await object.arrayBuffer());
	return [
		await embed.media({
			type: row.modality,
			dataUri: `data:${type};base64,${bytes.toString("base64")}`,
		}),
	];
}

export async function ingest(
	env: AppEnv,
	db: WorkspaceDb,
	organizationId: string,
	nodeIds: readonly NodeId[],
) {
	if (!nodeIds.length) return;
	const embed = embedder(env);
	const vectors = vectorStore(env);
	const rows = await db
		.select({
			id: node.id,
			postId: node.postId,
			threadId: node.threadId,
			kind: node.kind,
			modality: node.modality,
			text: node.text,
			channelId: node.channelId,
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
			if (embed && vectors && row.kind !== "town") {
				const values =
					row.kind === "artifact"
						? await embedMedia(env, db, embed, organizationId, row)
						: await embedText(db, embed, row);
				if (values)
					await storeVectors(db, vectors, organizationId, row, values);
			}
			await db
				.update(node)
				.set({ indexState: "indexed" })
				.where(eq(node.id, row.id));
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
