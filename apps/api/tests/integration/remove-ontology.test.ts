import { readdirSync, readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { expect, test } from "vitest";

const folder = new URL("../../drizzle/workspace/", import.meta.url);

function migrate(db: DatabaseSync, pick: (name: string) => boolean) {
	for (const name of readdirSync(folder)
		.filter((file) => file.endsWith(".sql") && pick(file))
		.sort())
		db.exec(
			readFileSync(new URL(name, folder), "utf8").replaceAll(
				"--> statement-breakpoint",
				"",
			),
		);
}

test("removing the ontology clears its copies and keeps every post", () => {
	const db = new DatabaseSync(":memory:");
	const rows = (table: string) =>
		db.prepare(`select count(*) as n from ${table}`).get()?.n;
	migrate(db, (name) => name < "0011");
	db.exec(`
		insert into workspace_identity (organization_id) values ('studio');
		insert into organization_channel (id, organization_id, name, slug, created_by_user_id)
			values ('general', 'studio', 'general', 'general', 'ada');
		insert into post (id, channel_id, author_id, author_name, body)
			values ('root', 'general', 'ada', 'Ada', 'Ship it');
		insert into post (id, channel_id, parent_id, root_id, author_id, author_name, body)
			values ('reply', 'general', 'root', 'root', 'ben', 'Ben', 'Done');
		insert into reaction (post_id, user_id, emoji) values ('root', 'ben', '🎉');
		insert into entity (id, type, ref_id) values ('p1', 'person', 'ada');
		insert into node (id, kind, post_id, channel_id, thread_id, author_id, modality, text)
			select id, 'post', id, 'general', 'root', 'p1', 'text', body from post;
		insert into link (from_id, to_id, type) values ('reply', 'root', 'reply_to');
		insert into node_mention values ('reply', 'p1');
		insert into node_chunk values ('root:0', 'root', 'm');
		insert into read_state (member_id) values ('ada');
		insert into outbox (kind, payload, available_at) values ('ingest', '{}', 0);
		insert into schedule values ('consolidate', 0), ('town', 0);
		insert into change_log (at, kind, data)
			values (0, 'post.created', '{}'), (0, 'ontology.changed', '{}');
	`);
	const posts = db.prepare("select * from post order by id").all();

	migrate(db, (name) => name >= "0011");

	expect(db.prepare("select * from post order by id").all()).toEqual(posts);
	expect(rows("reaction")).toBe(1);
	expect(db.prepare("select task from schedule").all()).toEqual([
		{ task: "town" },
	]);
	expect(db.prepare("select kind from change_log").all()).toEqual([
		{ kind: "post.created" },
	]);
	for (const table of [
		"entity",
		"link",
		"node",
		"node_chunk",
		"node_fts",
		"node_mention",
		"outbox",
		"read_state",
	])
		expect([table, rows(table)]).toEqual([table, 0]);
	db.close();
});
