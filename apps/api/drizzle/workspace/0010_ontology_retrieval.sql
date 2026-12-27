DELETE FROM `link` WHERE `origin` = 'derived';--> statement-breakpoint
DROP INDEX `link_decay_idx`;--> statement-breakpoint
ALTER TABLE `link` DROP COLUMN `origin`;--> statement-breakpoint
ALTER TABLE `link` DROP COLUMN `confidence`;--> statement-breakpoint
ALTER TABLE `link` DROP COLUMN `model`;--> statement-breakpoint
ALTER TABLE `link` DROP COLUMN `state`;--> statement-breakpoint
ALTER TABLE `link` DROP COLUMN `confirmed_at`;--> statement-breakpoint
DROP INDEX `node_status_idx`;--> statement-breakpoint
ALTER TABLE `node` DROP COLUMN `act`;--> statement-breakpoint
ALTER TABLE `node` DROP COLUMN `status`;