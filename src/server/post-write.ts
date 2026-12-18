import { and, eq, ne, sql } from "drizzle-orm";
import {
	organizationChannel,
	post,
	postConcept,
} from "#/db/schema/workspace.ts";
import { references } from "#/lib/ontology.ts";
import {
	type Membership,
	visibleChannel,
	visiblePost,
} from "#/server/authorization/workspace.ts";
import type { WorkspaceScope } from "#/server/context.ts";
import type { ChannelId } from "#/types/model.ts";
import type { PostTarget } from "#/types/posts.ts";

type Writer = {
	db: WorkspaceScope["db"];
	workspace: Membership;
	user: Pick<WorkspaceScope["user"], "id" | "name">;
};

type Content =
	| { kind: "town"; channelId: ChannelId }
	| ({ kind: "message"; target: PostTarget } & Pick<
			typeof post.$inferSelect,
			"body" | "attachments" | "mentions"
	  >);

function destination(workspace: Membership, target: PostTarget) {
	if (target.kind === "channel") {
		return {
			table: organizationChannel,
			fields: {
				channelId: organizationChannel.id,
				parentId: sql`null`.as(post.parentId.name),
				rootId: sql`null`.as(post.rootId.name),
			},
			where: and(
				eq(organizationChannel.id, target.channelId),
				visibleChannel(workspace),
			),
		};
	}
	return {
		table: post,
		fields: {
			channelId: post.channelId,
			parentId: post.id,
			rootId: sql`coalesce(${post.rootId}, ${post.id})`.as(post.rootId.name),
		},
		where: and(
			eq(post.id, target.parentId),
			ne(post.authorId, ""),
			visiblePost(workspace),
		),
	};
}

// Check before uploading, then repeat the same permission check in the INSERT
// in case the post or channel changed while files were being stored.
export function findDestination({ db, workspace }: Writer, target: PostTarget) {
	const { table, fields, where } = destination(workspace, target);
	return db.select({ id: fields.channelId }).from(table).where(where).get();
}

export async function insertPost(
	{ db, workspace, user }: Writer,
	content: Content,
) {
	const target: PostTarget =
		content.kind === "town"
			? { kind: "channel", channelId: content.channelId }
			: content.target;
	const { table, fields, where } = destination(workspace, target);
	const { body, attachments, mentions } =
		content.kind === "town"
			? { body: "Started a Town", attachments: [], mentions: [] }
			: content;
	const source = db
		.select({
			id: sql`null`.as(post.id.name),
			...fields,
			authorId: sql`${user.id}`.as(post.authorId.name),
			authorName: sql`${user.name}`.as(post.authorName.name),
			body: sql`${body}`.as(post.body.name),
			createdAt: sql`${post.createdAt.default}`.as(post.createdAt.name),
			attachments: sql`${JSON.stringify(attachments)}`.as(
				post.attachments.name,
			),
			mentions: sql`${JSON.stringify(mentions)}`.as(post.mentions.name),
			town: sql`${Number(content.kind === "town")}`.as(post.town.name),
		})
		.from(table)
		.where(where);
	const write = db
		.insert(post)
		.select(source)
		.returning({ id: post.id, channelId: post.channelId });

	const concepts = content.kind === "message" ? references(content.body) : [];
	if (!concepts.length) return (await write)[0];

	// Capture the source ID once, before inserting edges in the same batch.
	// A denied insert changes zero rows and cannot link to a previous post.
	const [created] = await db.batch([
		write,
		db.insert(postConcept).select(sql`
			with source as materialized (select last_insert_rowid() as id where changes() = 1)
			select source.id, value ->> 'kind', value ->> 'key', value ->> 'label'
			from source, json_each(${JSON.stringify(concepts)})
		`),
	]);
	return created[0];
}
