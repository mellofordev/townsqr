import { runReasons } from "@townsqr/contract/agent-runs";
import type { Attachment } from "@townsqr/contract/attachments";
import type { ChannelIcon } from "@townsqr/contract/channel-icon";
import type { ChannelId, MessageId, PostId } from "@townsqr/contract/model";
import type {
	NotificationId,
	NotificationKind,
	NotificationLevel,
} from "@townsqr/contract/notifications";
import type { Mention } from "@townsqr/contract/posts";
import type { RunStep } from "@townsqr/contract/sessions";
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

export const agentSession = sqliteTable(
	"agent_session",
	{
		id: text("id").primaryKey(),
		ownerId: text("owner_id").notNull(),
		// Answers messages that tag nobody.
		agentId: text("agent_id").notNull(),
		title: text("title").notNull(),
		project: text("project"),
		createdAt: integer("created_at").notNull(),
		activeAt: integer("active_at").notNull(),
		readAt: integer("read_at").notNull(),
	},
	(table) => [
		index("agent_session_owner_idx").on(table.ownerId, table.activeAt),
	],
);

export const sessionMessage = sqliteTable(
	"session_message",
	{
		id: text("id").primaryKey(),
		sessionId: text("session_id")
			.notNull()
			.references(() => agentSession.id, { onDelete: "cascade" }),
		authorId: text("author_id").notNull(),
		authorName: text("author_name").notNull(),
		body: text("body").notNull(),
		mentions: text("mentions", { mode: "json" })
			.$type<Mention[]>()
			.notNull()
			.default([]),
		runId: text("run_id"),
		createdAt: integer("created_at").notNull(),
	},
	(table) => [index("session_message_page_idx").on(table.sessionId, table.id)],
);

// A request for an agent's answer. The app on its owner's computer claims it,
// holds it under a short lease and returns one reply.
export const agentRun = sqliteTable(
	"agent_run",
	{
		id: text("id").primaryKey(),
		agentId: text("agent_id").notNull(),
		ownerId: text("owner_id").notNull(),
		callerId: text("caller_id").notNull(),
		postId: text("post_id")
			.$type<PostId>()
			.references(() => post.id, { onDelete: "cascade" }),
		messageId: text("message_id")
			.$type<MessageId>()
			.references(() => directMessage.id, { onDelete: "cascade" }),
		sessionMessageId: text("session_message_id").references(
			() => sessionMessage.id,
			{ onDelete: "cascade" },
		),
		sessionId: text("session_id").references(() => agentSession.id, {
			onDelete: "cascade",
		}),
		state: text("state", { enum: ["queued", "running", "done"] })
			.notNull()
			.default("queued"),
		lease: text("lease"),
		leaseUntil: integer("lease_until").notNull().default(0),
		attempts: integer("attempts").notNull().default(0),
		toolCalls: integer("tool_calls").notNull().default(0),
		// Set while older messages of the thread are unread. They end before it.
		unreadBefore: text("unread_before").$type<PostId>(),
		trusted: integer("trusted", { mode: "boolean" }).notNull().default(false),
		reason: text("reason", { enum: runReasons }).notNull().default("asked"),
		// The run that handed this one over, and the first run of the chain.
		parentId: text("parent_id"),
		chainId: text("chain_id"),
		depth: integer("depth").notNull().default(0),
		// Kept for runs in a session only.
		steps: text("steps", { mode: "json" })
			.$type<RunStep[]>()
			.notNull()
			.default([]),
		createdAt: integer("created_at").notNull(),
		startedAt: integer("started_at"),
		endedAt: integer("ended_at"),
	},
	(table) => [
		check(
			"agent_run_source",
			sql`(${table.postId} IS NOT NULL) + (${table.messageId} IS NOT NULL) + (${table.sessionMessageId} IS NOT NULL) = 1`,
		),
		index("agent_run_waiting_idx").on(table.ownerId, table.state, table.id),
		uniqueIndex("agent_run_post_idx").on(table.postId, table.agentId),
		uniqueIndex("agent_run_message_idx").on(table.messageId),
		uniqueIndex("agent_run_session_message_idx").on(
			table.sessionMessageId,
			table.agentId,
		),
		index("agent_run_session_idx").on(table.sessionId, table.state),
		index("agent_run_chain_idx").on(table.chainId),
	],
);

export const pageKinds = ["thread", "channel", "topic"] as const;

// Notes agents keep for each other. A page with a channel follows that
// channel's access and deletion. post_fts and page_fts index this table and
// post by rowid, so a migration that rebuilds either must rebuild its index.
export const page = sqliteTable(
	"page",
	{
		id: integer("id").primaryKey({ autoIncrement: true }),
		kind: text("kind", { enum: pageKinds }).notNull(),
		// A root post's ID, a channel's ID or a topic's short name.
		name: text("name").notNull(),
		channelId: text("channel_id")
			.$type<ChannelId>()
			.references(() => organizationChannel.id, { onDelete: "cascade" }),
		title: text("title").notNull(),
		body: text("body").notNull(),
		version: integer("version").notNull().default(1),
		// The last message a thread's page takes into account.
		coversUntil: text("covers_until").$type<PostId>(),
		writtenBy: text("written_by").notNull(),
		writtenAt: integer("written_at").notNull(),
	},
	(table) => [
		uniqueIndex("page_key_idx").on(
			table.kind,
			table.name,
			sql`coalesce(${table.channelId}, '')`,
		),
		index("page_channel_idx").on(table.channelId),
	],
);

export const pageVersion = sqliteTable(
	"page_version",
	{
		pageId: integer("page_id")
			.notNull()
			.references(() => page.id, { onDelete: "cascade" }),
		version: integer("version").notNull(),
		title: text("title").notNull(),
		body: text("body").notNull(),
		writtenBy: text("written_by").notNull(),
		writtenAt: integer("written_at").notNull(),
	},
	(table) => [primaryKey({ columns: [table.pageId, table.version] })],
);

export const pageSource = sqliteTable(
	"page_source",
	{
		pageId: integer("page_id")
			.notNull()
			.references(() => page.id, { onDelete: "cascade" }),
		postId: text("post_id")
			.$type<PostId>()
			.notNull()
			.references(() => post.id, { onDelete: "cascade" }),
	},
	(table) => [
		primaryKey({ columns: [table.pageId, table.postId] }),
		index("page_source_post_idx").on(table.postId),
	],
);

export const scheduledTasks = ["town"] as const;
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
