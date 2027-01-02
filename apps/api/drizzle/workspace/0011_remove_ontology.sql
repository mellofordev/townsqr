-- Empties the old ontology. The tables stay for one release, because the
-- previous version cannot save a post without them if we roll back.
DELETE FROM `change_log` WHERE `kind` = 'ontology.changed';--> statement-breakpoint
DELETE FROM `schedule` WHERE `task` = 'consolidate';--> statement-breakpoint
DELETE FROM `outbox`;--> statement-breakpoint
DELETE FROM `read_state`;--> statement-breakpoint
DELETE FROM `node_fts`;--> statement-breakpoint
DELETE FROM `node_mention`;--> statement-breakpoint
DELETE FROM `link`;--> statement-breakpoint
DELETE FROM `node`;--> statement-breakpoint
DELETE FROM `node_chunk`;--> statement-breakpoint
DELETE FROM `entity`;
