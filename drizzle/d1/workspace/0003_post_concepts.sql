CREATE TABLE `post_concept` (
	`post_id` integer NOT NULL,
	`kind` text NOT NULL,
	`key` text NOT NULL,
	`label` text NOT NULL,
	PRIMARY KEY(`post_id`, `kind`, `key`),
	FOREIGN KEY (`post_id`) REFERENCES `post`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `post_concept_lookup` ON `post_concept` (`kind`,`key`,`post_id`);