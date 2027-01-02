CREATE TABLE `agent_session` (
	`id` text PRIMARY KEY NOT NULL,
	`owner_id` text NOT NULL,
	`agent_id` text NOT NULL,
	`title` text NOT NULL,
	`project` text,
	`created_at` integer NOT NULL,
	`active_at` integer NOT NULL,
	`read_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `agent_session_owner_idx` ON `agent_session` (`owner_id`,`active_at`);--> statement-breakpoint
CREATE TABLE `session_message` (
	`id` text PRIMARY KEY NOT NULL,
	`session_id` text NOT NULL,
	`author_id` text NOT NULL,
	`author_name` text NOT NULL,
	`body` text NOT NULL,
	`mentions` text DEFAULT '[]' NOT NULL,
	`run_id` text,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`session_id`) REFERENCES `agent_session`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `session_message_page_idx` ON `session_message` (`session_id`,`id`);--> statement-breakpoint
CREATE TABLE `__new_agent_run` (
	`id` text PRIMARY KEY NOT NULL,
	`agent_id` text NOT NULL,
	`owner_id` text NOT NULL,
	`caller_id` text NOT NULL,
	`post_id` text,
	`message_id` text,
	`session_message_id` text,
	`session_id` text,
	`state` text DEFAULT 'queued' NOT NULL,
	`lease` text,
	`lease_until` integer DEFAULT 0 NOT NULL,
	`attempts` integer DEFAULT 0 NOT NULL,
	`tool_calls` integer DEFAULT 0 NOT NULL,
	`unread_before` text,
	`trusted` integer DEFAULT false NOT NULL,
	`reason` text DEFAULT 'asked' NOT NULL,
	`parent_id` text,
	`chain_id` text,
	`depth` integer DEFAULT 0 NOT NULL,
	`steps` text DEFAULT '[]' NOT NULL,
	`created_at` integer NOT NULL,
	`started_at` integer,
	`ended_at` integer,
	FOREIGN KEY (`post_id`) REFERENCES `post`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`message_id`) REFERENCES `direct_message`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`session_message_id`) REFERENCES `session_message`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`session_id`) REFERENCES `agent_session`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "agent_run_source" CHECK(("post_id" IS NOT NULL) + ("message_id" IS NOT NULL) + ("session_message_id" IS NOT NULL) = 1)
);
--> statement-breakpoint
INSERT INTO `__new_agent_run` (`id`, `agent_id`, `owner_id`, `caller_id`, `post_id`, `message_id`, `state`, `lease`, `lease_until`, `attempts`, `tool_calls`, `unread_before`, `trusted`, `reason`, `parent_id`, `chain_id`, `depth`, `created_at`) SELECT `id`, `agent_id`, `owner_id`, `caller_id`, `post_id`, `message_id`, `state`, `lease`, `lease_until`, `attempts`, `tool_calls`, `unread_before`, `trusted`, `reason`, `parent_id`, `chain_id`, `depth`, `created_at` FROM `agent_run`;--> statement-breakpoint
DROP TABLE `agent_run`;--> statement-breakpoint
ALTER TABLE `__new_agent_run` RENAME TO `agent_run`;--> statement-breakpoint
CREATE INDEX `agent_run_waiting_idx` ON `agent_run` (`owner_id`,`state`,`id`);--> statement-breakpoint
CREATE UNIQUE INDEX `agent_run_post_idx` ON `agent_run` (`post_id`,`agent_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `agent_run_message_idx` ON `agent_run` (`message_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `agent_run_session_message_idx` ON `agent_run` (`session_message_id`,`agent_id`);--> statement-breakpoint
CREATE INDEX `agent_run_session_idx` ON `agent_run` (`session_id`,`state`);--> statement-breakpoint
CREATE INDEX `agent_run_chain_idx` ON `agent_run` (`chain_id`);