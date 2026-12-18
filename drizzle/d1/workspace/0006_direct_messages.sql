CREATE TABLE `direct_message` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`conversation` text NOT NULL,
	`sender_id` text NOT NULL,
	`client_id` text NOT NULL,
	`body` text NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL
);
--> statement-breakpoint
CREATE INDEX `direct_message_history_idx` ON `direct_message` (`conversation`,`id`);--> statement-breakpoint
CREATE UNIQUE INDEX `direct_message_retry_idx` ON `direct_message` (`sender_id`,`client_id`);