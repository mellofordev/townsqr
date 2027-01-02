CREATE TABLE `page` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`kind` text NOT NULL,
	`name` text NOT NULL,
	`channel_id` text,
	`title` text NOT NULL,
	`body` text NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	`covers_until` text,
	`written_by` text NOT NULL,
	`written_at` integer NOT NULL,
	FOREIGN KEY (`channel_id`) REFERENCES `organization_channel`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `page_key_idx` ON `page` (`kind`,`name`,coalesce(`channel_id`, ''));--> statement-breakpoint
CREATE INDEX `page_channel_idx` ON `page` (`channel_id`);--> statement-breakpoint
CREATE TABLE `page_source` (
	`page_id` integer NOT NULL,
	`post_id` text NOT NULL,
	PRIMARY KEY(`page_id`, `post_id`),
	FOREIGN KEY (`page_id`) REFERENCES `page`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`post_id`) REFERENCES `post`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `page_source_post_idx` ON `page_source` (`post_id`);--> statement-breakpoint
CREATE TABLE `page_version` (
	`page_id` integer NOT NULL,
	`version` integer NOT NULL,
	`title` text NOT NULL,
	`body` text NOT NULL,
	`written_by` text NOT NULL,
	`written_at` integer NOT NULL,
	PRIMARY KEY(`page_id`, `version`),
	FOREIGN KEY (`page_id`) REFERENCES `page`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
ALTER TABLE `agent_run` ADD `tool_calls` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `agent_run` ADD `unread_before` text;--> statement-breakpoint
CREATE VIRTUAL TABLE `post_fts` USING fts5(`body`, content=`post`, content_rowid=`rowid`, tokenize='porter unicode61');--> statement-breakpoint
INSERT INTO `post_fts` (rowid, `body`) SELECT rowid, `body` FROM `post`;--> statement-breakpoint
CREATE TRIGGER `post_fts_insert` AFTER INSERT ON `post` BEGIN
	INSERT INTO `post_fts` (rowid, `body`) VALUES (new.rowid, new.`body`);
END;--> statement-breakpoint
CREATE TRIGGER `post_fts_update` AFTER UPDATE OF `body` ON `post` BEGIN
	INSERT INTO `post_fts` (`post_fts`, rowid, `body`) VALUES ('delete', old.rowid, old.`body`);
	INSERT INTO `post_fts` (rowid, `body`) VALUES (new.rowid, new.`body`);
END;--> statement-breakpoint
CREATE TRIGGER `post_fts_delete` AFTER DELETE ON `post` BEGIN
	INSERT INTO `post_fts` (`post_fts`, rowid, `body`) VALUES ('delete', old.rowid, old.`body`);
END;--> statement-breakpoint
CREATE VIRTUAL TABLE `page_fts` USING fts5(`title`, `body`, content=`page`, content_rowid=`id`, tokenize='porter unicode61');--> statement-breakpoint
CREATE TRIGGER `page_fts_insert` AFTER INSERT ON `page` BEGIN
	INSERT INTO `page_fts` (rowid, `title`, `body`) VALUES (new.`id`, new.`title`, new.`body`);
END;--> statement-breakpoint
CREATE TRIGGER `page_fts_update` AFTER UPDATE OF `title`, `body` ON `page` BEGIN
	INSERT INTO `page_fts` (`page_fts`, rowid, `title`, `body`) VALUES ('delete', old.`id`, old.`title`, old.`body`);
	INSERT INTO `page_fts` (rowid, `title`, `body`) VALUES (new.`id`, new.`title`, new.`body`);
END;--> statement-breakpoint
CREATE TRIGGER `page_fts_delete` AFTER DELETE ON `page` BEGIN
	INSERT INTO `page_fts` (`page_fts`, rowid, `title`, `body`) VALUES ('delete', old.`id`, old.`title`, old.`body`);
END;
