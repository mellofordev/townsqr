CREATE TABLE `user_presence` (
	`user_id` text PRIMARY KEY NOT NULL,
	`away` integer DEFAULT false NOT NULL,
	`status_emoji` text,
	`status_text` text,
	`status_clear_at` integer,
	`updated_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
