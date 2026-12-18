CREATE TABLE `workspace_invitation` (
	`id` text PRIMARY KEY NOT NULL,
	`organization_id` text NOT NULL,
	`email` text NOT NULL,
	`code` text NOT NULL,
	`invited_by` text NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	`expires_at` integer NOT NULL,
	FOREIGN KEY (`organization_id`) REFERENCES `organization`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`invited_by`) REFERENCES `organization_member`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `workspace_invitation_code_unique` ON `workspace_invitation` (`code`);--> statement-breakpoint
CREATE UNIQUE INDEX `workspace_invitation_email_idx` ON `workspace_invitation` (`organization_id`,`email`);--> statement-breakpoint
ALTER TABLE `organization` ADD `shared_invites_enabled` integer DEFAULT true NOT NULL;