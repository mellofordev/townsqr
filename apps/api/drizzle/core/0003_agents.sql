ALTER TABLE `user` ADD `agent_kind` text;--> statement-breakpoint
ALTER TABLE `user` ADD `agent_owner_id` text REFERENCES organization_member(id) ON DELETE cascade;--> statement-breakpoint
CREATE INDEX `user_agent_owner_idx` ON `user` (`agent_owner_id`);