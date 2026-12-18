CREATE TABLE `channel_member` (
	`channel_id` text NOT NULL,
	`member_id` text NOT NULL,
	PRIMARY KEY(`member_id`, `channel_id`),
	FOREIGN KEY (`channel_id`) REFERENCES `organization_channel`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `channel_member_channel_idx` ON `channel_member` (`channel_id`);--> statement-breakpoint
ALTER TABLE `organization_channel` ADD `restricted` integer DEFAULT false NOT NULL;