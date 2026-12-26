CREATE TABLE `notification` (
	`id` text PRIMARY KEY NOT NULL,
	`member_id` text NOT NULL,
	`kind` text NOT NULL,
	`actor_member_id` text NOT NULL,
	`actor_name` text NOT NULL,
	`channel_id` text,
	`post_id` text,
	`root_id` text,
	`message_id` text,
	`preview` text NOT NULL,
	`created_at` integer NOT NULL,
	`read_at` integer,
	FOREIGN KEY (`channel_id`) REFERENCES `organization_channel`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`post_id`) REFERENCES `post`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `notification_member_idx` ON `notification` (`member_id`,`id`);--> statement-breakpoint
CREATE INDEX `notification_unread_idx` ON `notification` (`member_id`,`read_at`);--> statement-breakpoint
CREATE INDEX `notification_post_idx` ON `notification` (`post_id`);--> statement-breakpoint
CREATE TABLE `notification_preference` (
	`member_id` text NOT NULL,
	`channel_id` text NOT NULL,
	`level` text NOT NULL,
	PRIMARY KEY(`member_id`, `channel_id`),
	FOREIGN KEY (`channel_id`) REFERENCES `organization_channel`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `notification_preference_channel_idx` ON `notification_preference` (`channel_id`,`level`);