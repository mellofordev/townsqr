CREATE TABLE `channel_member` (
	`channel_id` text NOT NULL,
	`member_id` text NOT NULL,
	PRIMARY KEY(`member_id`, `channel_id`),
	FOREIGN KEY (`channel_id`) REFERENCES `organization_channel`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `channel_member_channel_idx` ON `channel_member` (`channel_id`);--> statement-breakpoint
CREATE TABLE `direct_message` (
	`id` text PRIMARY KEY NOT NULL,
	`conversation` text NOT NULL,
	`sender_id` text NOT NULL,
	`client_id` text NOT NULL,
	`body` text NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL
);
--> statement-breakpoint
CREATE INDEX `direct_message_history_idx` ON `direct_message` (`conversation`,`id`);--> statement-breakpoint
CREATE UNIQUE INDEX `direct_message_retry_idx` ON `direct_message` (`sender_id`,`client_id`);--> statement-breakpoint
CREATE TABLE `organization_channel` (
	`id` text PRIMARY KEY NOT NULL,
	`organization_id` text NOT NULL,
	`name` text NOT NULL,
	`slug` text NOT NULL,
	`restricted` integer DEFAULT false NOT NULL,
	`created_by_user_id` text NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`organization_id`) REFERENCES `workspace_identity`(`organization_id`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
CREATE UNIQUE INDEX `organization_channel_org_slug_idx` ON `organization_channel` (`organization_id`,`slug`);--> statement-breakpoint
CREATE TABLE `post` (
	`id` text PRIMARY KEY NOT NULL,
	`channel_id` text NOT NULL,
	`parent_id` text,
	`root_id` text,
	`author_id` text NOT NULL,
	`author_name` text NOT NULL,
	`body` text NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	`attachments` text DEFAULT '[]' NOT NULL,
	`mentions` text DEFAULT '[]' NOT NULL,
	`town` integer DEFAULT false NOT NULL,
	FOREIGN KEY (`channel_id`) REFERENCES `organization_channel`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`parent_id`) REFERENCES `post`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`root_id`) REFERENCES `post`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "post_parent_root" CHECK(("post"."parent_id" IS NULL) = ("post"."root_id" IS NULL))
);
--> statement-breakpoint
CREATE INDEX `post_channel_page` ON `post` (`channel_id`,`root_id`,`id`);--> statement-breakpoint
CREATE INDEX `post_root_page` ON `post` (`root_id`,`id`);--> statement-breakpoint
CREATE TABLE `post_concept` (
	`post_id` text NOT NULL,
	`kind` text NOT NULL,
	`key` text NOT NULL,
	`label` text NOT NULL,
	PRIMARY KEY(`post_id`, `kind`, `key`),
	FOREIGN KEY (`post_id`) REFERENCES `post`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `post_concept_lookup` ON `post_concept` (`kind`,`key`,`post_id`);--> statement-breakpoint
CREATE TABLE `reaction` (
	`post_id` text NOT NULL,
	`user_id` text NOT NULL,
	`emoji` text NOT NULL,
	PRIMARY KEY(`post_id`, `emoji`, `user_id`),
	FOREIGN KEY (`post_id`) REFERENCES `post`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `workspace_identity` (
	`slot` integer PRIMARY KEY DEFAULT 1 NOT NULL,
	`organization_id` text NOT NULL,
	CONSTRAINT "singleton" CHECK("workspace_identity"."slot" = 1)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `workspace_identity_organization_id_unique` ON `workspace_identity` (`organization_id`);