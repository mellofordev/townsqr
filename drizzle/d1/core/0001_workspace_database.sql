CREATE TABLE `workspace_database` (
	`binding` text PRIMARY KEY NOT NULL,
	`database_id` text NOT NULL,
	`deployed` integer DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `workspace_database_database_id_unique` ON `workspace_database` (`database_id`);