CREATE TABLE `entity` (
	`id` text PRIMARY KEY NOT NULL,
	`type` text NOT NULL,
	`ref_id` text NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `entity_ref_idx` ON `entity` (`type`,`ref_id`);--> statement-breakpoint
CREATE TABLE `link` (
	`from_id` text NOT NULL,
	`to_id` text NOT NULL,
	`type` text NOT NULL,
	`origin` text NOT NULL,
	`confidence` real DEFAULT 1 NOT NULL,
	`model` text,
	`state` text DEFAULT 'active' NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	`confirmed_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	PRIMARY KEY(`from_id`, `to_id`, `type`),
	FOREIGN KEY (`from_id`) REFERENCES `node`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`to_id`) REFERENCES `node`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `link_to_idx` ON `link` (`to_id`,`type`);--> statement-breakpoint
CREATE INDEX `link_decay_idx` ON `link` (`origin`,`state`,`confirmed_at`);--> statement-breakpoint
CREATE TABLE `node` (
	`id` text PRIMARY KEY NOT NULL,
	`kind` text NOT NULL,
	`post_id` text NOT NULL,
	`channel_id` text NOT NULL,
	`thread_id` text NOT NULL,
	`author_id` text NOT NULL,
	`modality` text NOT NULL,
	`text` text NOT NULL,
	`act` text,
	`status` text,
	`weight` real DEFAULT 0 NOT NULL,
	`index_state` text DEFAULT 'pending' NOT NULL,
	`attempts` integer DEFAULT 0 NOT NULL,
	`fts_id` integer,
	`created_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`post_id`) REFERENCES `post`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`channel_id`) REFERENCES `organization_channel`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`author_id`) REFERENCES `entity`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `node_fts_row_idx` ON `node` (`fts_id`);--> statement-breakpoint
CREATE INDEX `node_channel_idx` ON `node` (`channel_id`,`id`);--> statement-breakpoint
CREATE INDEX `node_post_idx` ON `node` (`post_id`);--> statement-breakpoint
CREATE INDEX `node_thread_idx` ON `node` (`thread_id`);--> statement-breakpoint
CREATE INDEX `node_author_idx` ON `node` (`author_id`,`id`);--> statement-breakpoint
CREATE INDEX `node_status_idx` ON `node` (`status`,`id`);--> statement-breakpoint
CREATE INDEX `node_index_state_idx` ON `node` (`index_state`,`attempts`);--> statement-breakpoint
CREATE TABLE `node_chunk` (
	`vector_id` text PRIMARY KEY NOT NULL,
	`node_id` text NOT NULL,
	`model` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `node_chunk_node_idx` ON `node_chunk` (`node_id`);--> statement-breakpoint
CREATE TABLE `node_mention` (
	`node_id` text NOT NULL,
	`person_id` text NOT NULL,
	PRIMARY KEY(`node_id`, `person_id`),
	FOREIGN KEY (`node_id`) REFERENCES `node`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`person_id`) REFERENCES `entity`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `node_mention_person_idx` ON `node_mention` (`person_id`,`node_id`);--> statement-breakpoint
CREATE TABLE `read_state` (
	`member_id` text PRIMARY KEY NOT NULL,
	`seen_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL
);
--> statement-breakpoint
DROP TABLE `post_concept`;--> statement-breakpoint
CREATE VIRTUAL TABLE `node_fts` USING fts5(`text`, tokenize = 'trigram');--> statement-breakpoint
CREATE TRIGGER `node_fts_insert` AFTER INSERT ON `node` BEGIN
	INSERT INTO `node_fts` (`text`) VALUES (new.`text`);
	UPDATE `node` SET `fts_id` = last_insert_rowid() WHERE `id` = new.`id`;
END;--> statement-breakpoint
CREATE TRIGGER `node_fts_update` AFTER UPDATE OF `text` ON `node` BEGIN
	UPDATE `node_fts` SET `text` = new.`text` WHERE rowid = new.`fts_id`;
END;--> statement-breakpoint
CREATE TRIGGER `node_fts_delete` AFTER DELETE ON `node` BEGIN
	DELETE FROM `node_fts` WHERE rowid = old.`fts_id`;
END;
