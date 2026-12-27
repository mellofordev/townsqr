import type { Attachment } from "@townsqr/contract/attachments";
import type { ChannelIcon } from "@townsqr/contract/channel-icon";
import type { ChannelId, MessageId, PostId } from "@townsqr/contract/model";
import type {
	NotificationId,
	NotificationKind,
	NotificationLevel,
} from "@townsqr/contract/notifications";
import {
	entityTypes,
	linkTypes,
	modalities,
	type NodeId,
	nodeKinds,
	nodeStatuses,
	speechActs,
} from "@townsqr/contract/ontology";
import type { Mention } from "@townsqr/contract/posts";
import { sql } from "drizzle-orm";
import {
	type AnySQLiteColumn,
	check,
	index,
	integer,
	primaryKey,
	real,
	sqliteTable,
	text,
	uniqueIndex,
} from "drizzle-orm/sqlite-core";
import { timestamp, timestampNow } from "./timestamps.ts";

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
		id: text("id").$type<ChannelId>().primaryKey(),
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
		icon: text("icon", { mode: "json" }).$type<ChannelIcon>(),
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

// A conversation is the ordered pair of workspace membership IDs. Messages
// have no channel, post, or concept links, including when both IDs are equal.
export const directMessage = sqliteTable(
	"direct_message",
	{
		id: text("id").$type<MessageId>().primaryKey(),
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
		id: text("id").$type<PostId>().primaryKey(),
		channelId: text("channel_id")
			.$type<ChannelId>()
			.notNull()
			.references(() => organizationChannel.id, { onDelete: "cascade" }),
		parentId: text("parent_id")
			.$type<PostId>()
			.references((): AnySQLiteColumn => post.id, {
				onDelete: "cascade",
			}),
		rootId: text("root_id")
			.$type<PostId>()
			.references((): AnySQLiteColumn => post.id, {
				onDelete: "cascade",
			}),
		authorId: text("author_id").notNull(),
		authorName: text("author_name").notNull(),
		body: text("body").notNull(),
		createdAt: timestampNow("created_at"),
		editedAt: timestamp("edited_at"),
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

export const customEmoji = sqliteTable("custom_emoji", {
	id: text("id").primaryKey(),
	name: text("name").notNull().unique(),
	createdByUserId: text("created_by_user_id").notNull(),
	createdAt: timestampNow("created_at"),
});

export const reaction = sqliteTable(
	"reaction",
	{
		postId: text("post_id")
			.$type<PostId>()
			.notNull()
			.references(() => post.id, { onDelete: "cascade" }),
		userId: text("user_id").notNull(),
		emoji: text("emoji").notNull(),
	},
	(table) => [
		primaryKey({ columns: [table.postId, table.emoji, table.userId] }),
	],
);

export const entity = sqliteTable(
	"entity",
	{
		id: text("id").primaryKey(),
		type: text("type", { enum: entityTypes }).notNull(),
		refId: text("ref_id").notNull(),
		createdAt: timestampNow("created_at"),
	},
	(table) => [uniqueIndex("entity_ref_idx").on(table.type, table.refId)],
);

export const node = sqliteTable(
	"node",
	{
		id: text("id").$type<NodeId>().primaryKey(),
		kind: text("kind", { enum: nodeKinds }).notNull(),
		postId: text("post_id")
			.$type<PostId>()
			.notNull()
			.references(() => post.id, { onDelete: "cascade" }),
		channelId: text("channel_id")
			.$type<ChannelId>()
			.notNull()
			.references(() => organizationChannel.id, { onDelete: "cascade" }),
		threadId: text("thread_id").$type<PostId>().notNull(),
		authorId: text("author_id")
			.notNull()
			.references(() => entity.id),
		modality: text("modality", { enum: modalities }).notNull(),
		text: text("text").notNull(),
		act: text("act", { enum: speechActs }),
		status: text("status", { enum: nodeStatuses }),
		weight: real("weight").notNull().default(0),
		indexState: text("index_state", {
			enum: ["pending", "indexed", "failed"],
		})
			.notNull()
			.default("pending"),
		attempts: integer("attempts").notNull().default(0),
		ftsId: integer("fts_id"),
		createdAt: timestampNow("created_at"),
	},
	(table) => [
		uniqueIndex("node_fts_row_idx").on(table.ftsId),
		index("node_channel_idx").on(table.channelId, table.id),
		index("node_post_idx").on(table.postId),
		index("node_thread_idx").on(table.threadId),
		index("node_author_idx").on(table.authorId, table.id),
		index("node_status_idx").on(table.status, table.id),
		index("node_index_state_idx").on(table.indexState, table.attempts),
	],
);

export const nodeMention = sqliteTable(
	"node_mention",
	{
		nodeId: text("node_id")
			.$type<NodeId>()
			.notNull()
			.references(() => node.id, { onDelete: "cascade" }),
		personId: text("person_id")
			.notNull()
			.references(() => entity.id),
	},
	(table) => [
		primaryKey({ columns: [table.nodeId, table.personId] }),
		index("node_mention_person_idx").on(table.personId, table.nodeId),
	],
);

export const link = sqliteTable(
	"link",
	{
		fromId: text("from_id")
			.$type<NodeId>()
			.notNull()
			.references(() => node.id, { onDelete: "cascade" }),
		toId: text("to_id")
			.$type<NodeId>()
			.notNull()
			.references(() => node.id, { onDelete: "cascade" }),
		type: text("type", { enum: linkTypes }).notNull(),
		origin: text("origin", { enum: ["structural", "derived"] }).notNull(),
		confidence: real("confidence").notNull().default(1),
		model: text("model"),
		state: text("state", { enum: ["active", "decayed"] })
			.notNull()
			.default("active"),
		createdAt: timestampNow("created_at"),
		confirmedAt: timestampNow("confirmed_at"),
	},
	(table) => [
		primaryKey({ columns: [table.fromId, table.toId, table.type] }),
		index("link_to_idx").on(table.toId, table.type),
		index("link_decay_idx").on(table.origin, table.state, table.confirmedAt),
	],
);

// No foreign key: rows must outlive a deleted node so its vectors can be
// removed from Vectorize afterwards.
export const nodeChunk = sqliteTable(
	"node_chunk",
	{
		vectorId: text("vector_id").primaryKey(),
		nodeId: text("node_id").$type<NodeId>().notNull(),
		model: text("model").notNull(),
	},
	(table) => [index("node_chunk_node_idx").on(table.nodeId)],
);

export const readState = sqliteTable("read_state", {
	memberId: text("member_id").primaryKey(),
	seenAt: timestampNow("seen_at"),
});

// Every committed change in order. Sockets catch up from a sequence number,
// and each row names who may see it: listed members, a channel's readers, or everyone.
export const changeLog = sqliteTable(
	"change_log",
	{
		seq: integer("seq").primaryKey({ autoIncrement: true }),
		at: integer("at").notNull(),
		kind: text("kind").notNull(),
		channelId: text("channel_id").$type<ChannelId>(),
		members: text("members", { mode: "json" }).$type<string[]>(),
		data: text("data", { mode: "json" }).notNull(),
	},
	(table) => [index("change_log_at_idx").on(table.at)],
);

// One row per recipient. Channel and post keys cascade, so deleted content
// takes its notifications with it.
export const notification = sqliteTable(
	"notification",
	{
		id: text("id").$type<NotificationId>().primaryKey(),
		memberId: text("member_id").notNull(),
		kind: text("kind").$type<NotificationKind>().notNull(),
		actorMemberId: text("actor_member_id").notNull(),
		actorName: text("actor_name").notNull(),
		channelId: text("channel_id")
			.$type<ChannelId>()
			.references(() => organizationChannel.id, { onDelete: "cascade" }),
		postId: text("post_id")
			.$type<PostId>()
			.references(() => post.id, { onDelete: "cascade" }),
		rootId: text("root_id").$type<PostId>(),
		messageId: text("message_id").$type<MessageId>(),
		preview: text("preview").notNull(),
		createdAt: integer("created_at").notNull(),
		readAt: integer("read_at"),
	},
	(table) => [
		index("notification_member_idx").on(table.memberId, table.id),
		index("notification_unread_idx").on(table.memberId, table.readAt),
		index("notification_post_idx").on(table.postId),
	],
);

export const notificationPreference = sqliteTable(
	"notification_preference",
	{
		memberId: text("member_id").notNull(),
		channelId: text("channel_id")
			.$type<ChannelId>()
			.notNull()
			.references(() => organizationChannel.id, { onDelete: "cascade" }),
		level: text("level").$type<NotificationLevel>().notNull(),
	},
	(table) => [
		primaryKey({ columns: [table.memberId, table.channelId] }),
		index("notification_preference_channel_idx").on(
			table.channelId,
			table.level,
		),
	],
);

export const outboxKinds = ["ingest"] as const;
export type OutboxKind = (typeof outboxKinds)[number];

export const outbox = sqliteTable(
	"outbox",
	{
		id: integer("id").primaryKey({ autoIncrement: true }),
		kind: text("kind", { enum: outboxKinds }).notNull(),
		payload: text("payload", { mode: "json" }).$type<unknown>().notNull(),
		attempts: integer("attempts").notNull().default(0),
		availableAt: integer("available_at").notNull(),
	},
	(table) => [index("outbox_available_idx").on(table.availableAt)],
);

export const scheduledTasks = ["consolidate", "town"] as const;
export type ScheduledTask = (typeof scheduledTasks)[number];

export const schedule = sqliteTable("schedule", {
	task: text("task", { enum: scheduledTasks }).primaryKey(),
	dueAt: integer("due_at").notNull(),
});

export type TownPerson = { memberId: string; name: string; image?: string };

// Who joined a Town and when it ended. The post's creation time is its start.
export const townSession = sqliteTable("town_session", {
	postId: text("post_id")
		.$type<PostId>()
		.primaryKey()
		.references(() => post.id, { onDelete: "cascade" }),
	people: text("people", { mode: "json" })
		.$type<TownPerson[]>()
		.notNull()
		.default(sql`'[]'`),
	endedAt: integer("ended_at"),
});
