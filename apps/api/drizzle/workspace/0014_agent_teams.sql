ALTER TABLE `agent_run` ADD `trusted` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `agent_run` ADD `reason` text DEFAULT 'asked' NOT NULL;--> statement-breakpoint
ALTER TABLE `agent_run` ADD `parent_id` text;--> statement-breakpoint
ALTER TABLE `agent_run` ADD `chain_id` text;--> statement-breakpoint
ALTER TABLE `agent_run` ADD `depth` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
CREATE INDEX `agent_run_chain_idx` ON `agent_run` (`chain_id`);