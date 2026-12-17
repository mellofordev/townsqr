// Run with Node after bun install. Only synthetic data and ephemeral local D1 bindings.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";
import { Miniflare } from "miniflare";

const message = sqliteTable("message", {
	org: text("org"),
	room: text("room"),
	seq: integer("seq"),
	sender: text("sender"),
	clientId: text("client_id"),
	createdAt: integer("created_at"),
	body: text("body"),
});

const sizes = [80, 300, 1000];
const rooms = Array.from({ length: 20 }, () => randomUUID());
const users = Array.from({ length: 100 }, () => randomUUID());
const org = randomUUID();
const count = 20_000;

async function measure(d1, bodyBytes) {
	const db = drizzle(d1);
	await db.run(sql`CREATE TABLE message (
		org TEXT NOT NULL, room TEXT NOT NULL, seq INTEGER NOT NULL,
		sender TEXT NOT NULL, client_id TEXT NOT NULL,
		created_at INTEGER NOT NULL, body TEXT NOT NULL,
		PRIMARY KEY (org, room, seq),
		UNIQUE (org, room, sender, client_id)
	)`);
	const size = async () => (await d1.prepare("SELECT 1").all()).meta.size_after;
	const before = await size();
	const body = "x".repeat(bodyBytes);
	const row = (i) => ({
		org,
		room: rooms[i % rooms.length],
		seq: Math.floor(i / rooms.length) + 1,
		sender: users[i % users.length],
		clientId: randomUUID(),
		createdAt: 1_800_000_000_000 + i,
		body,
	});

	// 70 bound parameters per statement. Batching speeds up fixture creation only.
	let written = 0;
	for (let i = 0; i < count; i += 200) {
		const batch = [];
		for (let j = 0; j < 200; j += 10) {
			batch.push(
				db
					.insert(message)
					.values(Array.from({ length: 10 }, (_, k) => row(i + j + k))),
			);
		}
		for (const { meta } of await db.batch(batch)) written += meta.rows_written;
	}
	const bytes = (await size()) - before;
	assert.ok(bytes >= count * bodyBytes);
	const history = d1.prepare(
		"SELECT * FROM message WHERE org = ? AND room = ? AND seq < ? ORDER BY seq DESC LIMIT 50",
	);
	const { results, meta } = await history.bind(org, rooms[0], 501).all();
	assert.deepEqual(
		results.map((r) => r.seq),
		Array.from({ length: 50 }, (_, i) => 500 - i),
	);
	assert.equal(
		(await history.bind(randomUUID(), rooms[0], 501).all()).results.length,
		0,
	);

	// A failed batch must leave no partial send. A network retry must not add a row.
	const send = row(count);
	await assert.rejects(
		db.batch([
			db.insert(message).values(send),
			db.insert(message).values(send),
		]),
	);
	const [saved] = await db.insert(message).values(send).returning();
	assert.equal(saved.clientId, send.clientId);
	const retry = await db
		.insert(message)
		.values({ ...send, seq: send.seq + 1 })
		.onConflictDoNothing({
			target: [message.org, message.room, message.sender, message.clientId],
		})
		.returning();
	assert.equal(retry.length, 0);
	assert.equal(
		await d1.prepare("SELECT count(*) AS n FROM message").first("n"),
		count + 1,
	);

	return {
		bodyBytes,
		messages: count,
		bytesPerMessage: Math.round(bytes / count),
		rowsWrittenPerMessage: written / count,
		rowsReadFor50: meta.rows_read,
	};
}

const mf = new Miniflare({
	cf: false,
	modules: true,
	script: "export default { fetch() { return new Response() } }",
	d1Databases: sizes.map((n) => `TEST_${n}`),
});
try {
	const report = [];
	for (const n of sizes)
		report.push(await measure(await mf.getD1Database(`TEST_${n}`), n));
	console.table(report);
} finally {
	await mf.dispose();
}
