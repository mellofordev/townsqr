import type { ChannelId, PostId } from "@townsqr/contract/model";
import type { PostTarget } from "@townsqr/contract/posts";
import { and, eq, ne, sql } from "drizzle-orm";
import { newPostId } from "#/core/ids.ts";
import { statement } from "#/db/client.ts";
import { organizationChannel, post } from "#/db/schema/workspace.ts";
import { nodeStatements } from "#/modules/ontology/materialize.ts";
import type { WorkspaceScope } from "#/modules/workspaces/membership.ts";
import {
	type Membership,
	visibleChannel,
	visiblePost,
} from "#/modules/workspaces/permissions.ts";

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
	users = new Map<string, string>(),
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
	const id = newPostId();
	const source = db
		.select({
			id: sql`${id}`.as(post.id.name),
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
	// A denied insert writes no post, so the node statements find no source row.
	const [created] = await db.$client.batch<{
		id: PostId;
		channel_id: ChannelId;
	}>([
		statement(db, write),
		...nodeStatements(db, [{ id, authorId: user.id, body, mentions }], users),
	]);
	const row = created?.results[0];
	return row ? { id: row.id, channelId: row.channel_id } : undefined;
}
