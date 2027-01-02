import type { Page } from "@townsqr/contract/agent-runs";
import { maxPageLength, refOf } from "@townsqr/contract/agent-tools";
import type { ChannelId, PostId } from "@townsqr/contract/model";
import { and, eq, inArray, isNull, lt, type SQL, sql } from "drizzle-orm";
import {
	type organizationChannel,
	page,
	pageSource,
	pageVersion,
	post,
} from "#/db/schema/workspace.ts";
import type { WorkspaceDb } from "#/engine/storage.ts";
import {
	citedRefs,
	keepCited,
	searchTerms,
	uncitedLines,
	withoutPosts,
} from "#/modules/pages/text.ts";

type PageRow = typeof page.$inferSelect;
type Channel = Pick<
	typeof organizationChannel.$inferSelect,
	"id" | "name" | "slug" | "restricted"
>;

// The channels one run may read. Everything below takes it, so a page or
// message outside it does not exist for that run.
export type Reach = {
	channels: ReadonlyMap<ChannelId, Channel>;
	// Where the run was asked. Null in a direct message.
	home: Channel | null;
};

const maxVersions = 20;

const reachable = ({ channels }: Reach) =>
	sql`(select value from json_each(${JSON.stringify([...channels.keys()])}))`;

export function findPost(db: WorkspaceDb, reach: Reach, ref: string) {
	const time = `${ref.slice(0, 8)}-${ref.slice(8, 12)}`;
	return db
		.select({
			id: post.id,
			channelId: post.channelId,
			rootId: post.rootId,
			authorId: post.authorId,
		})
		.from(post)
		.where(
			and(
				sql`${post.id} >= ${time} and ${post.id} < ${`${time}~`}`,
				sql`${post.channelId} in ${reachable(reach)}`,
			),
		)
		.all()
		.find((row) => row.authorId && refOf(row.id) === ref);
}

function keyOf(reach: Reach, row: PageRow) {
	if (row.kind === "topic") return `topic/${row.name}`;
	if (row.kind === "channel")
		return `channel/${reach.channels.get(row.name as ChannelId)?.slug}`;
	return `thread/${refOf(row.name)}`;
}

// A page is shown only to readers of every message behind it, which also
// covers a channel that became private after the page was written. Lines
// whose message was deleted are left out.
export function readPage(
	db: WorkspaceDb,
	reach: Reach,
	row: PageRow | undefined,
): Page | null {
	if (!row || (row.channelId && !reach.channels.has(row.channelId)))
		return null;
	const sources = db
		.select({
			id: post.id,
			channelId: post.channelId,
			authorId: post.authorId,
			editedAt: post.editedAt,
		})
		.from(pageSource)
		.innerJoin(post, eq(post.id, pageSource.postId))
		.where(eq(pageSource.pageId, row.id))
		.all();
	if (sources.some((source) => !reach.channels.has(source.channelId)))
		return null;
	const body = keepCited(
		row.body,
		new Map(
			sources
				.filter((source) => source.authorId)
				.map((source) => [
					refOf(source.id),
					{ edited: (source.editedAt?.getTime() ?? 0) > row.writtenAt },
				]),
		),
	);
	if (body === null) return null;
	return {
		key: keyOf(reach, row),
		title: row.title,
		body,
		version: row.version,
	};
}

type Place = Pick<PageRow, "kind" | "name" | "channelId">;

const at = ({ kind, name, channelId }: Place): SQL | undefined =>
	and(
		eq(page.kind, kind),
		eq(page.name, name),
		channelId ? eq(page.channelId, channelId) : isNull(page.channelId),
	);

const rowAt = (db: WorkspaceDb, place: Place) =>
	db.select().from(page).where(at(place)).get();

export function threadPage(
	db: WorkspaceDb,
	reach: Reach,
	rootId: PostId,
	channelId: ChannelId,
) {
	const row = rowAt(db, { kind: "thread", name: rootId, channelId });
	const text = readPage(db, reach, row);
	return row?.coversUntil && text
		? { page: text, coversUntil: row.coversUntil }
		: null;
}

export function channelPage(db: WorkspaceDb, reach: Reach, id: ChannelId) {
	return readPage(
		db,
		reach,
		rowAt(db, { kind: "channel", name: id, channelId: id }),
	);
}

// A private channel keeps its own topics, apart from the workspace's.
export function openPage(db: WorkspaceDb, reach: Reach, key: string) {
	const [kind, name = ""] = key.trim().split("/");
	if (kind === "channel") {
		const channel = findChannel(reach, name);
		return channel ? channelPage(db, reach, channel.id) : null;
	}
	if (kind === "thread") {
		const found = findPost(db, reach, name);
		return found
			? (threadPage(db, reach, found.rootId ?? found.id, found.channelId)
					?.page ?? null)
			: null;
	}
	if (kind !== "topic") return null;
	const rows = db
		.select()
		.from(page)
		.where(and(eq(page.kind, "topic"), eq(page.name, name)))
		.all();
	const preferred = [reach.home?.id, null];
	const order = ({ channelId }: PageRow) => {
		const place = preferred.indexOf(channelId);
		return place === -1 ? preferred.length : place;
	};
	for (const row of rows.sort((a, b) => order(a) - order(b))) {
		const found = readPage(db, reach, row);
		if (found) return found;
	}
	return null;
}

export function findChannel({ channels }: Reach, name: string) {
	const wanted = name.trim().replace(/^#/, "").toLowerCase();
	return [...channels.values()].find(
		(channel) =>
			channel.slug === wanted || channel.name.toLowerCase() === wanted,
	);
}

// Pages that point at this one.
export function pagesLinkingTo(db: WorkspaceDb, reach: Reach, key: string) {
	return db
		.select()
		.from(page)
		.where(sql`instr(${page.body}, ${`[[${key}]]`}) > 0`)
		.limit(20)
		.all()
		.flatMap((row) => readPage(db, reach, row) ?? [])
		.map(({ key, title }) => ({ key, title }));
}

const recentMatches = 500;

// All words first, then any word. Only the newest matches are ranked, which
// keeps a common word cheap in a large workspace.
function matching<T>(query: string, find: (match: string) => T[]) {
	const terms = searchTerms(query);
	if (!terms.length) return [];
	const found = find(terms.join(" AND "));
	return found.length || terms.length === 1 ? found : find(terms.join(" OR "));
}

export function searchPages(
	db: WorkspaceDb,
	reach: Reach,
	query: string,
	limit = 5,
) {
	const terms = searchTerms(query);
	if (!terms.length) return [];
	const ids = db
		.all<{ id: number }>(
			sql`select rowid as id from page_fts where page_fts match ${terms.join(" OR ")}
				order by bm25(page_fts, 4.0, 1.0) limit 50`,
		)
		.map((row) => row.id);
	if (!ids.length) return [];
	const rows = new Map(
		db
			.select()
			.from(page)
			.where(inArray(page.id, ids))
			.all()
			.map((row) => [row.id, row]),
	);
	return ids
		.flatMap((id) => readPage(db, reach, rows.get(id)) ?? [])
		.slice(0, limit)
		.map(({ key, title }) => ({ key, title }));
}

export function searchPosts(
	db: WorkspaceDb,
	reach: Reach,
	query: string,
	limit = 8,
) {
	return matching(query, (match) =>
		db.all<{
			id: PostId;
			channelId: ChannelId;
			author: string;
			text: string;
			at: number;
		}>(
			sql`select id, channel_id as channelId, author_name as author, text, created_at as at from (
				select p.id, p.channel_id, p.author_name, p.created_at,
					snippet(post_fts, 0, '', '', '…', 48) as text, bm25(post_fts) as score
				from post_fts join post p on p.rowid = post_fts.rowid
				where post_fts match ${match} and p.author_id <> ''
					and p.channel_id in ${reachable(reach)}
				order by post_fts.rowid desc limit ${recentMatches}
			) order by score limit ${limit}`,
		),
	);
}

type Draft = {
	title: string;
	body: string;
	version: number;
	writtenBy: string;
	coversUntil?: PostId;
};

// Returns what went wrong, in words the agent can act on.
export function savePage(
	db: WorkspaceDb,
	reach: Reach,
	place: Place,
	draft: Draft,
): { version: number } | { problem: string } {
	const { title, body, writtenBy, coversUntil } = draft;
	if (body.length > maxPageLength)
		return { problem: `Keep the page under ${maxPageLength} characters.` };
	const [loose] = uncitedLines(body);
	if (loose)
		return {
			problem: `This line cites no message: ${JSON.stringify(loose.slice(0, 200))}. End every line with the [post …] it comes from, or leave it out.`,
		};
	const refs = citedRefs(body);
	if (!refs.length) return { problem: "Cite at least one message." };
	const sources = refs.map((ref) => ({ ref, found: findPost(db, reach, ref) }));
	const unknown = sources.find(({ found }) => !found);
	if (unknown)
		return {
			problem: `There is no message [post ${unknown.ref}]. Copy references exactly as you read them.`,
		};
	return db.transaction(() => {
		const current = rowAt(db, place);
		const readable = readPage(db, reach, current);
		if (readable ? readable.version !== draft.version : draft.version !== 0)
			return {
				problem: readable
					? `The page changed. It is now version ${readable.version}. Open it again and add your changes to it.`
					: "This page does not exist yet. Use version 0.",
			};
		const now = Date.now();
		const content = { title, body, writtenBy, writtenAt: now, coversUntil };
		if (current && readable)
			db.insert(pageVersion)
				.values({
					pageId: current.id,
					version: current.version,
					title: current.title,
					body: current.body,
					writtenBy: current.writtenBy,
					writtenAt: current.writtenAt,
				})
				.run();
		// A page this run may not read starts over, without its old text.
		if (current && !readable)
			db.delete(page).where(eq(page.id, current.id)).run();
		const saved =
			current && readable
				? db
						.update(page)
						.set({ ...content, version: current.version + 1 })
						.where(eq(page.id, current.id))
						.returning({ id: page.id, version: page.version })
						.get()
				: db
						.insert(page)
						.values({ ...place, ...content })
						.returning({ id: page.id, version: page.version })
						.get();
		if (!saved) throw new Error("The page was not saved.");
		db.delete(pageSource).where(eq(pageSource.pageId, saved.id)).run();
		for (const { found } of sources)
			if (found)
				db.insert(pageSource)
					.values({ pageId: saved.id, postId: found.id })
					.run();
		db.delete(pageVersion)
			.where(
				and(
					eq(pageVersion.pageId, saved.id),
					lt(pageVersion.version, saved.version - maxVersions),
				),
			)
			.run();
		return { version: saved.version };
	});
}

// Call before the posts go. What agents noted from a deleted message goes
// with it, in every version.
export function forgetPosts(db: WorkspaceDb, postIds: readonly PostId[]) {
	const ids = sql`(select value from json_each(${JSON.stringify(postIds)}))`;
	const rows = db
		.selectDistinct({ id: page.id, body: page.body })
		.from(page)
		.innerJoin(pageSource, eq(pageSource.pageId, page.id))
		.where(sql`${pageSource.postId} in ${ids}`)
		.all();
	for (const { id, body } of rows) {
		const kept = withoutPosts(body, postIds);
		if (kept === null) db.delete(page).where(eq(page.id, id)).run();
		else if (kept !== body)
			db.update(page).set({ body: kept }).where(eq(page.id, id)).run();
	}
	if (!postIds.length) return;
	const versions = db
		.select({
			pageId: pageVersion.pageId,
			version: pageVersion.version,
			body: pageVersion.body,
		})
		.from(pageVersion)
		.where(
			sql`exists (select 1 from json_each(${JSON.stringify(postIds.map(refOf))}) as gone
				where instr(${pageVersion.body}, gone.value) > 0)`,
		)
		.all();
	for (const { pageId, version } of versions)
		db.delete(pageVersion)
			.where(
				and(eq(pageVersion.pageId, pageId), eq(pageVersion.version, version)),
			)
			.run();
}

export function citedPosts(db: WorkspaceDb, channelId: ChannelId) {
	return db
		.selectDistinct({ id: post.id })
		.from(pageSource)
		.innerJoin(post, eq(post.id, pageSource.postId))
		.where(eq(post.channelId, channelId))
		.all()
		.map((row) => row.id);
}
