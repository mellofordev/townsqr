import { sql } from "drizzle-orm";
import {
	foreignKey,
	index,
	integer,
	sqliteTable,
	text,
	uniqueIndex,
} from "drizzle-orm/sqlite-core";
import { user } from "./auth.ts";
import { timestamp, timestampNow } from "./timestamps.ts";

export const organization = sqliteTable(
	"organization",
	{
		id: text("id").primaryKey(),
		slug: text("slug").notNull().unique(),
		name: text("name").notNull(),
		logoId: text("logo_id"),
		type: text("type").notNull(),
		databaseBinding: text("database_binding").notNull().unique(),
		state: text("state", { enum: ["provisioning", "active"] })
			.notNull()
			.default("provisioning"),
		inviteCode: text("invite_code").notNull().unique(),
		sharedInvitesEnabled: integer("shared_invites_enabled", { mode: "boolean" })
			.notNull()
			.default(true),
		createdByUserId: text("created_by_user_id")
			.notNull()
			.references(() => user.id, { onDelete: "restrict" }),
		createdAt: timestampNow("created_at"),
		updatedAt: timestampNow("updated_at"),
	},
	(table) => [
		uniqueIndex("organization_provisioning_owner_idx")
			.on(table.createdByUserId)
			.where(sql`${table.state} = 'provisioning'`),
		index("organization_created_by_user_id_idx").on(table.createdByUserId),
	],
);

export const organizationMember = sqliteTable(
	"organization_member",
	{
		id: text("id").primaryKey(),
		organizationId: text("organization_id")
			.notNull()
			.references(() => organization.id, { onDelete: "cascade" }),
		userId: text("user_id")
			.notNull()
			.references(() => user.id, { onDelete: "cascade" }),
		role: text("role", { enum: ["owner", "admin", "member"] })
			.default("member")
			.notNull(),
		createdAt: timestampNow("created_at"),
	},
	(table) => [
		uniqueIndex("organization_member_org_user_idx").on(
			table.organizationId,
			table.userId,
		),
		index("organization_member_user_id_idx").on(table.userId),
	],
);

// Invitations must be resolvable before the recipient has a workspace binding.
export const workspaceInvitation = sqliteTable(
	"workspace_invitation",
	{
		id: text("id").primaryKey(),
		organizationId: text("organization_id")
			.notNull()
			.references(() => organization.id, { onDelete: "cascade" }),
		email: text("email").notNull(),
		code: text("code").notNull().unique(),
		invitedBy: text("invited_by")
			.notNull()
			.references(() => organizationMember.id, { onDelete: "cascade" }),
		createdAt: timestampNow("created_at"),
		expiresAt: timestamp("expires_at").notNull(),
	},
	(table) => [
		uniqueIndex("workspace_invitation_email_idx").on(
			table.organizationId,
			table.email,
		),
	],
);

export const activeWorkspace = sqliteTable(
	"active_workspace",
	{
		userId: text("user_id").primaryKey(),
		organizationId: text("organization_id").notNull(),
	},
	(table) => [
		foreignKey({
			columns: [table.organizationId, table.userId],
			foreignColumns: [
				organizationMember.organizationId,
				organizationMember.userId,
			],
		}).onDelete("cascade"),
	],
);

export type Organization = typeof organization.$inferSelect;
export type OrganizationMember = typeof organizationMember.$inferSelect;

// The deployment job keeps Cloudflare UUIDs here. App requests use only the
// binding stored on the organization, so they need no management API token.
export const workspaceDatabase = sqliteTable("workspace_database", {
	binding: text("binding").primaryKey(),
	databaseId: text("database_id").notNull().unique(),
	deployed: integer("deployed", { mode: "boolean" }).notNull().default(false),
});
