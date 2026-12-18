ALTER TABLE `post` ADD `attachments` text DEFAULT '[]' NOT NULL;--> statement-breakpoint
ALTER TABLE `post` ADD `mentions` text DEFAULT '[]' NOT NULL;