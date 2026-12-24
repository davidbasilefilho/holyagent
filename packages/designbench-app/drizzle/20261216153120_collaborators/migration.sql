CREATE TABLE `collaborators` (
	`github_id` text PRIMARY KEY,
	`login` text NOT NULL,
	`permission` text NOT NULL,
	`checked_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `human_statuses` (
	`id` text PRIMARY KEY,
	`evaluator` text NOT NULL,
	`round` text NOT NULL,
	`run_id` text NOT NULL,
	`condition` text NOT NULL,
	`vision` integer NOT NULL,
	`status` text NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `human_statuses_cell_idx` ON `human_statuses` (`evaluator`,`round`,`condition`,`vision`);