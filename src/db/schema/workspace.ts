import { sql } from "drizzle-orm";
import {
	check,
	index,
	integer,
	sqliteTable,
	text,
	uniqueIndex,
} from "drizzle-orm/sqlite-core";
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

export type OrganizationChannel = typeof organizationChannel.$inferSelect;
export type OrganizationInvite = typeof organizationInvite.$inferSelect;
export type OrganizationInviteChannel =
	typeof organizationInviteChannel.$inferSelect;
