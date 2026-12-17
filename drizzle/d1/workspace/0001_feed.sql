CREATE TABLE `post` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`channel_id` text NOT NULL,
	`parent_id` integer,
	`root_id` integer,
	`author_id` text NOT NULL,
	`author_name` text NOT NULL,
	`body` text NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`channel_id`) REFERENCES `organization_channel`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`parent_id`) REFERENCES `post`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`root_id`) REFERENCES `post`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "post_parent_root" CHECK(("post"."parent_id" IS NULL) = ("post"."root_id" IS NULL))
);
--> statement-breakpoint
CREATE INDEX `post_channel_page` ON `post` (`channel_id`,`root_id`,`id`);--> statement-breakpoint
CREATE INDEX `post_root_page` ON `post` (`root_id`,`id`);--> statement-breakpoint
CREATE TABLE `reaction` (
	`post_id` integer NOT NULL,
	`user_id` text NOT NULL,
	`emoji` text NOT NULL,
	PRIMARY KEY(`post_id`, `emoji`, `user_id`),
	FOREIGN KEY (`post_id`) REFERENCES `post`(`id`) ON UPDATE no action ON DELETE cascade
);
