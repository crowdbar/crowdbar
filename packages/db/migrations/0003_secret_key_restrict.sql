ALTER TABLE `project` ADD `secret_key_hash` text;--> statement-breakpoint
ALTER TABLE `project` ADD `restrict_estimates` integer DEFAULT false NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX `project_secret_key_hash_unique` ON `project` (`secret_key_hash`);