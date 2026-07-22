CREATE TABLE `board_versions` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`board_id` text NOT NULL,
	`revision` integer NOT NULL,
	`data` text NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`created_by` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `board_versions_board_revision_unique` ON `board_versions` (`board_id`,`revision`);--> statement-breakpoint
CREATE INDEX `board_versions_board_created_at_idx` ON `board_versions` (`board_id`,`created_at`);