import { sql } from "drizzle-orm";
import {
	type AnySQLiteColumn,
	check,
	index,
	integer,
	primaryKey,
	sqliteTable,
	text,
	uniqueIndex,
} from "drizzle-orm/sqlite-core";
import type { Attachment } from "../../types/attachments.ts";
import type { Mention } from "../../types/model.ts";
import { kinds } from "../../types/ontology.ts";
import { timestampNow } from "./timestamps.ts";

// A physical database can be claimed by exactly one organization.
export const workspaceIdentity = sqliteTable(
	"workspace_identity",
	{
		slot: integer("slot").primaryKey().default(1),
		organizationId: text("organization_id").notNull().unique(),
	},
	(table) => [check("singleton", sql`${table.slot} = 1`)],
);

export const organizationChannel = sqliteTable(
	"organization_channel",
	{
		id: text("id").primaryKey(),
		organizationId: text("organization_id")
			.notNull()
			.references(() => workspaceIdentity.organizationId, {
				onDelete: "restrict",
			}),
		name: text("name").notNull(),
		slug: text("slug").notNull(),
		restricted: integer("restricted", { mode: "boolean" })
			.notNull()
			.default(false),
		createdByUserId: text("created_by_user_id").notNull(),
		createdAt: timestampNow("created_at"),
		updatedAt: timestampNow("updated_at"),
	},
	(table) => [
		uniqueIndex("organization_channel_org_slug_idx").on(
			table.organizationId,
			table.slug,
		),
	],
);

// Use membership IDs so leaving and rejoining does not restore a private grant.
export const channelMember = sqliteTable(
	"channel_member",
	{
		channelId: text("channel_id")
			.notNull()
			.references(() => organizationChannel.id, { onDelete: "cascade" }),
		memberId: text("member_id").notNull(),
	},
	(table) => [
		primaryKey({ columns: [table.memberId, table.channelId] }),
		index("channel_member_channel_idx").on(table.channelId),
	],
);

// Retain the earlier email invite tables for existing databases. New joins use the workspace code.
export const organizationInvite = sqliteTable(
	"organization_invite",
	{
		id: text("id").primaryKey(),
		organizationId: text("organization_id")
			.notNull()
			.references(() => workspaceIdentity.organizationId, {
				onDelete: "restrict",
			}),
		email: text("email").notNull(),
		inviteCode: text("invite_code").notNull(),
		role: text("role").default("member").notNull(),
		status: text("status").default("pending").notNull(),
		invitedByUserId: text("invited_by_user_id").notNull(),
		createdAt: timestampNow("created_at"),
	},
	(table) => [
		index("organization_invite_organization_id_idx").on(table.organizationId),
		uniqueIndex("pending_invite_email_idx")
			.on(table.organizationId, table.email)
			.where(sql`${table.status} = 'pending'`),
	],
);

export const organizationInviteChannel = sqliteTable(
	"organization_invite_channel",
	{
		id: text("id").primaryKey(),
		inviteId: text("invite_id")
			.notNull()
			.references(() => organizationInvite.id, { onDelete: "cascade" }),
		channelId: text("channel_id")
			.notNull()
			.references(() => organizationChannel.id, { onDelete: "cascade" }),
		createdAt: timestampNow("created_at"),
	},
	(table) => [
		uniqueIndex("organization_invite_channel_invite_channel_idx").on(
			table.inviteId,
			table.channelId,
		),
		index("organization_invite_channel_channel_id_idx").on(table.channelId),
	],
);

// A conversation is the ordered pair of workspace membership IDs. Messages
// have no channel, post, or concept links, including when both IDs are equal.
export const directMessage = sqliteTable(
	"direct_message",
	{
		id: integer("id").primaryKey({ autoIncrement: true }),
		conversation: text("conversation").notNull(),
		senderId: text("sender_id").notNull(),
		clientId: text("client_id").notNull(),
		body: text("body").notNull(),
		createdAt: timestampNow("created_at"),
	},
	(table) => [
		index("direct_message_history_idx").on(table.conversation, table.id),
		uniqueIndex("direct_message_retry_idx").on(table.senderId, table.clientId),
	],
);

// Each reply is a post. The root lets us page conversations without splitting
// their replies or making a separate query for each level.
export const post = sqliteTable(
	"post",
	{
		id: integer("id").primaryKey({ autoIncrement: true }),
		channelId: text("channel_id")
			.notNull()
			.references(() => organizationChannel.id, { onDelete: "cascade" }),
		parentId: integer("parent_id").references((): AnySQLiteColumn => post.id, {
			onDelete: "cascade",
		}),
		rootId: integer("root_id").references((): AnySQLiteColumn => post.id, {
			onDelete: "cascade",
		}),
		authorId: text("author_id").notNull(),
		authorName: text("author_name").notNull(),
		body: text("body").notNull(),
		createdAt: timestampNow("created_at"),
		attachments: text("attachments", { mode: "json" })
			.$type<Attachment[]>()
			.notNull()
			.default([]),
		mentions: text("mentions", { mode: "json" })
			.$type<Mention[]>()
			.notNull()
			.default([]),
		town: integer("town", { mode: "boolean" }).notNull().default(false),
	},
	(table) => [
		check(
			"post_parent_root",
			sql`(${table.parentId} IS NULL) = (${table.rootId} IS NULL)`,
		),
		index("post_channel_page").on(table.channelId, table.rootId, table.id),
		index("post_root_page").on(table.rootId, table.id),
	],
);

export const reaction = sqliteTable(
	"reaction",
	{
		postId: integer("post_id")
			.notNull()
			.references(() => post.id, { onDelete: "cascade" }),
		userId: text("user_id").notNull(),
		emoji: text("emoji").notNull(),
	},
	(table) => [
		primaryKey({ columns: [table.postId, table.emoji, table.userId] }),
	],
);

// Each edge is backed by one source post. Never store a global description or
// count that would mix facts with different channel visibility.
export const postConcept = sqliteTable(
	"post_concept",
	{
		postId: integer("post_id")
			.notNull()
			.references(() => post.id, { onDelete: "cascade" }),
		kind: text("kind", { enum: kinds }).notNull(),
		key: text("key").notNull(),
		label: text("label").notNull(),
	},
	(table) => [
		primaryKey({ columns: [table.postId, table.kind, table.key] }),
		index("post_concept_lookup").on(table.kind, table.key, table.postId),
	],
);
