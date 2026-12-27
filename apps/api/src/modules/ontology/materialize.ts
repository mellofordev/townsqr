import type { PostId } from "@townsqr/contract/model";
import type { NodeId } from "@townsqr/contract/ontology";
import type { Mention } from "@townsqr/contract/posts";
import { and, eq, inArray, sql } from "drizzle-orm";
import type { CoreDatabase } from "#/db/client.ts";
import { organizationMember } from "#/db/schema/core.ts";
import { entity, node, post } from "#/db/schema/workspace.ts";
import type { WorkspaceDb } from "#/engine/storage.ts";

export type Source = {
	id: PostId;
	authorId: string;
	body: string;
	mentions: Mention[];
};

const linkPattern = /\/posts\/([0-9a-f-]{36})(?:#comment-([0-9a-f-]{36}))?/gi;

function linkedIds(body: string) {
	const ids = new Set<string>();
	for (const match of body.matchAll(linkPattern)) {
		const target = (match[2] ?? match[1])?.toLowerCase();
		if (target) ids.add(target);
	}
	return [...ids];
}

export async function mentionedUsers(
	core: CoreDatabase,
	organizationId: string,
	sources: readonly Pick<Source, "mentions">[],
) {
	const memberIds = [
		...new Set(sources.flatMap((s) => s.mentions.map((m) => m.memberId))),
	];
	if (!memberIds.length) return new Map<string, string>();
	const rows = await core
		.select({ id: organizationMember.id, userId: organizationMember.userId })
		.from(organizationMember)
		.where(
			and(
				eq(organizationMember.organizationId, organizationId),
				inArray(organizationMember.id, memberIds),
			),
		);
	return new Map(rows.map((row) => [row.id, row.userId]));
}

const personFor = (column: unknown) =>
	sql`(select ${entity.id} from ${entity} where ${entity.type} = 'person' and ${entity.refId} = ${column})`;

export function nodeStatements(
	sources: readonly Source[],
	users: Map<string, string>,
) {
	const ids = JSON.stringify(sources.map((s) => s.id));
	const inSources = sql`${post.id} in (select value from json_each(${ids}))`;
	const live = sql`${inSources} and ${post.authorId} <> ''`;
	const people = new Set(sources.map((s) => s.authorId));
	const mentions: { node: PostId; user: string }[] = [];
	const links: { from: PostId; to: string }[] = [];
	for (const source of sources) {
		for (const mention of source.mentions) {
			const user = users.get(mention.memberId);
			if (!user) continue;
			people.add(user);
			mentions.push({ node: source.id, user });
		}
		for (const target of linkedIds(source.body))
			if (target !== source.id) links.push({ from: source.id, to: target });
	}
	const entities = JSON.stringify(
		[...people]
			.filter(Boolean)
			.map((ref) => ({ id: crypto.randomUUID(), ref })),
	);
	const thread = sql`coalesce(${post.rootId}, ${post.id})`;
	return [
		sql`
			insert into ${entity} (id, type, ref_id)
			select value ->> 'id', 'person', value ->> 'ref' from json_each(${entities}) where true
			on conflict (type, ref_id) do nothing
		`,
		sql`
			insert into ${node} (id, kind, post_id, channel_id, thread_id, author_id, modality, text, created_at)
			select ${post.id},
				case when ${post.town} then 'town' when ${post.parentId} is null then 'post' else 'reply' end,
				${post.id}, ${post.channelId}, ${thread}, ${personFor(post.authorId)},
				'text', ${post.body}, ${post.createdAt}
			from ${post} where ${live}
			on conflict (id) do nothing
		`,
		sql`
			insert into ${node} (id, kind, post_id, channel_id, thread_id, author_id, modality, text, created_at)
			select file.value ->> 'id', 'artifact', ${post.id}, ${post.channelId}, ${thread},
				${personFor(post.authorId)},
				case
					when file.value ->> 'preview' like 'image/%' then 'image'
					when file.value ->> 'preview' like 'video/%' then 'video'
					else 'file'
				end,
				file.value ->> 'name', ${post.createdAt}
			from ${post}, json_each(${post.attachments}) file where ${live}
			on conflict (id) do nothing
		`,
		sql`
			insert into link (from_id, to_id, type, origin)
			select ${post.id}, ${post.parentId}, 'reply_to', 'structural' from ${post}
			where ${live}
				and exists (select 1 from ${node} where ${node.id} = ${post.id})
				and exists (select 1 from ${node} where ${node.id} = ${post.parentId})
			on conflict do nothing
		`,
		sql`
			insert into link (from_id, to_id, type, origin)
			select ${post.id}, file.value ->> 'id', 'attaches', 'structural'
			from ${post}, json_each(${post.attachments}) file
			where ${live}
				and exists (select 1 from ${node} where ${node.id} = ${post.id})
				and exists (select 1 from ${node} where ${node.id} = file.value ->> 'id')
			on conflict do nothing
		`,
		sql`
			insert into link (from_id, to_id, type, origin)
			select value ->> 'from', value ->> 'to', 'links_to', 'structural'
			from json_each(${JSON.stringify(links)})
			where exists (select 1 from ${node} where ${node.id} = value ->> 'from')
				and exists (select 1 from ${node} where ${node.id} = value ->> 'to')
			on conflict do nothing
		`,
		sql`
			insert into node_mention (node_id, person_id)
			select value ->> 'node', ${personFor(sql`value ->> 'user'`)}
			from json_each(${JSON.stringify(mentions)})
			where exists (select 1 from ${node} where ${node.id} = value ->> 'node')
			on conflict do nothing
		`,
	];
}

// Links the author wrote into the old text go; the reply and file links stay.
export function rewriteNodeStatements(
	source: Source,
	users: Map<string, string>,
) {
	return [
		sql`
			update ${node} set text = ${source.body}, index_state = 'pending', attempts = 0
			where ${node.id} = ${source.id}
		`,
		sql`
			delete from link
			where from_id = ${source.id} and type = 'links_to' and origin = 'structural'
		`,
		sql`delete from node_mention where node_id = ${source.id}`,
		...nodeStatements([source], users),
	];
}

export async function nodeIdsFor(db: WorkspaceDb, postIds: readonly PostId[]) {
	if (!postIds.length) return [];
	const rows = await db
		.select({ id: node.id })
		.from(node)
		.where(inArray(node.postId, [...postIds]));
	return rows.map((row) => row.id as NodeId);
}
