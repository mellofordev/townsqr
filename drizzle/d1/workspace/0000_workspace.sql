CREATE TABLE `organization_channel` (
	`id` text PRIMARY KEY NOT NULL,
	`organization_id` text NOT NULL,
	`name` text NOT NULL,
	`slug` text NOT NULL,
	`created_by_user_id` text NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`organization_id`) REFERENCES `workspace_identity`(`organization_id`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
CREATE UNIQUE INDEX `organization_channel_org_slug_idx` ON `organization_channel` (`organization_id`,`slug`);--> statement-breakpoint
CREATE TABLE `organization_invite` (
	`id` text PRIMARY KEY NOT NULL,
	`organization_id` text NOT NULL,
	`email` text NOT NULL,
	`invite_code` text NOT NULL,
	`role` text DEFAULT 'member' NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`invited_by_user_id` text NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`organization_id`) REFERENCES `workspace_identity`(`organization_id`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
CREATE INDEX `organization_invite_organization_id_idx` ON `organization_invite` (`organization_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `pending_invite_email_idx` ON `organization_invite` (`organization_id`,`email`) WHERE "organization_invite"."status" = 'pending';--> statement-breakpoint
CREATE TABLE `organization_invite_channel` (
	`id` text PRIMARY KEY NOT NULL,
	`invite_id` text NOT NULL,
	`channel_id` text NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`invite_id`) REFERENCES `organization_invite`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`channel_id`) REFERENCES `organization_channel`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `organization_invite_channel_invite_channel_idx` ON `organization_invite_channel` (`invite_id`,`channel_id`);--> statement-breakpoint
CREATE INDEX `organization_invite_channel_channel_id_idx` ON `organization_invite_channel` (`channel_id`);--> statement-breakpoint
CREATE TABLE `workspace_identity` (
	`slot` integer PRIMARY KEY DEFAULT 1 NOT NULL,
	`organization_id` text NOT NULL,
	CONSTRAINT "singleton" CHECK("workspace_identity"."slot" = 1)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `workspace_identity_organization_id_unique` ON `workspace_identity` (`organization_id`);