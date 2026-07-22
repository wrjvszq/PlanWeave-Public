CREATE TABLE `boards` (
	`id` text PRIMARY KEY NOT NULL,
	`owner_email` text NOT NULL,
	`data` text NOT NULL,
	`revision` integer DEFAULT 1 NOT NULL,
	`updated_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`updated_by` text NOT NULL
);
