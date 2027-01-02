CREATE TABLE `agent_run` (
	`id` text PRIMARY KEY NOT NULL,
	`agent_id` text NOT NULL,
	`owner_id` text NOT NULL,
	`caller_id` text NOT NULL,
	`post_id` text,
	`message_id` text,
	`state` text DEFAULT 'queued' NOT NULL,
	`lease` text,
	`lease_until` integer DEFAULT 0 NOT NULL,
	`attempts` integer DEFAULT 0 NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`post_id`) REFERENCES `post`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`message_id`) REFERENCES `direct_message`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "agent_run_source" CHECK(("agent_run"."post_id" IS NULL) <> ("agent_run"."message_id" IS NULL))
);
--> statement-breakpoint
CREATE INDEX `agent_run_waiting_idx` ON `agent_run` (`owner_id`,`state`,`id`);--> statement-breakpoint
CREATE UNIQUE INDEX `agent_run_post_idx` ON `agent_run` (`post_id`,`agent_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `agent_run_message_idx` ON `agent_run` (`message_id`);