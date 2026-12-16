-- Report Hub queue v2: same-VIN merging, report reuse, Mac watcher tokens.
-- Idempotent (IF NOT EXISTS) so it can be re-run safely.

-- Follower jobs ride on a leader job pulling the same VIN (never claimed themselves).
ALTER TABLE `hub_jobs` ADD COLUMN IF NOT EXISTS `parent_job_id` INT UNSIGNED DEFAULT NULL AFTER `report_id`;
-- 1 when the job was answered from a recent stored report (maxAgeHours).
ALTER TABLE `hub_jobs` ADD COLUMN IF NOT EXISTS `reused` TINYINT(1) NOT NULL DEFAULT 0 AFTER `parent_job_id`;
ALTER TABLE `hub_jobs` ADD INDEX IF NOT EXISTS `idx_hub_jobs_parent` (`parent_job_id`);

-- Watcher heartbeat (separate from Claude's own check-in). last_seen_at becomes optional:
-- a watcher can register an agent before Claude ever checks in.
ALTER TABLE `hub_agents` MODIFY COLUMN `last_seen_at` DATETIME DEFAULT NULL;
ALTER TABLE `hub_agents` ADD COLUMN IF NOT EXISTS `watcher_seen_at` DATETIME DEFAULT NULL AFTER `app_version`;
ALTER TABLE `hub_agents` ADD COLUMN IF NOT EXISTS `watcher_version` VARCHAR(40) DEFAULT NULL AFTER `watcher_seen_at`;

-- Watcher tokens (gmza_<40 base62>): only the SHA-256 is stored. Can only poll the queue.
CREATE TABLE IF NOT EXISTS `hub_agent_tokens` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `agent_id` VARCHAR(80) NOT NULL,
  `token_prefix` VARCHAR(20) NOT NULL,
  `token_hash` CHAR(64) NOT NULL,
  `created_by_admin_id` INT UNSIGNED DEFAULT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `last_used_at` DATETIME DEFAULT NULL,
  `revoked_at` DATETIME DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_hub_agent_tokens_hash` (`token_hash`),
  KEY `idx_hub_agent_tokens_agent` (`agent_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
