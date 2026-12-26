CREATE TABLE `town_session` (
	`post_id` text PRIMARY KEY NOT NULL,
	`people` text DEFAULT '[]' NOT NULL,
	`ended_at` integer,
	FOREIGN KEY (`post_id`) REFERENCES `post`(`id`) ON UPDATE no action ON DELETE cascade
);
