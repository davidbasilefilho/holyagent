ALTER TABLE `human_scores` ADD `writer` text DEFAULT '' NOT NULL;
--> statement-breakpoint
-- Rows written before this migration are keyed by the evaluator's login. Record that login as the
-- writer of each score, then key every row by the immutable GitHub id the login belonged to, from
-- the signed-in users, the collaborator checks and the maintainer's default id. A row whose login
-- names no known account keeps its login and stays readable, and so does a row whose new key another
-- row of the same evaluator and cell already holds (two old logins of one account).
UPDATE `human_scores` SET `writer` = `evaluator` WHERE `writer` = '';
--> statement-breakpoint
CREATE TABLE `_login_ids` (`login` text PRIMARY KEY, `github_id` text NOT NULL);
--> statement-breakpoint
-- The maintainer's id goes in first, so a later account that took the login cannot claim those rows.
INSERT OR IGNORE INTO `_login_ids` (`login`, `github_id`) VALUES ('davidbasilefilho', '39467981');
--> statement-breakpoint
INSERT OR IGNORE INTO `_login_ids` (`login`, `github_id`)
SELECT lower(`github_login`), `github_id` FROM `user` WHERE `github_login` IS NOT NULL AND `github_id` IS NOT NULL;
--> statement-breakpoint
INSERT OR IGNORE INTO `_login_ids` (`login`, `github_id`) SELECT lower(`login`), `github_id` FROM `collaborators`;
--> statement-breakpoint
UPDATE OR IGNORE `human_scores` SET
	`id` = (SELECT `github_id` FROM `_login_ids` WHERE `login` = `human_scores`.`evaluator`) || substr(`id`, length(`evaluator`) + 1),
	`evaluator` = (SELECT `github_id` FROM `_login_ids` WHERE `login` = `human_scores`.`evaluator`)
WHERE `evaluator` IN (SELECT `login` FROM `_login_ids`);
--> statement-breakpoint
UPDATE OR IGNORE `human_notes` SET
	`id` = (SELECT `github_id` FROM `_login_ids` WHERE `login` = `human_notes`.`evaluator`) || substr(`id`, length(`evaluator`) + 1),
	`evaluator` = (SELECT `github_id` FROM `_login_ids` WHERE `login` = `human_notes`.`evaluator`)
WHERE `evaluator` IN (SELECT `login` FROM `_login_ids`);
--> statement-breakpoint
UPDATE OR IGNORE `human_statuses` SET
	`id` = (SELECT `github_id` FROM `_login_ids` WHERE `login` = `human_statuses`.`evaluator`) || substr(`id`, length(`evaluator`) + 1),
	`evaluator` = (SELECT `github_id` FROM `_login_ids` WHERE `login` = `human_statuses`.`evaluator`)
WHERE `evaluator` IN (SELECT `login` FROM `_login_ids`);
--> statement-breakpoint
DROP TABLE `_login_ids`;
