-- Report Hub foundation (docs/report-hub-plan.md, docs/autocheck-hub-audit.md).
-- gomez-framework becomes the hub: consumer apps (StarKeeper, OFG…) request provider
-- reports with API keys; the Mac agent (Claude + Chrome) pulls them through MCP tools.
-- Additive only: new tables + one nullable-default column on admins. Idempotent.
-- All DATETIME columns hold UTC (written with UTC_TIMESTAMP()).

ALTER TABLE `admins`
  ADD COLUMN IF NOT EXISTS `hub_agent` TINYINT(1) NOT NULL DEFAULT 0
  COMMENT 'May act as a Report Hub agent through MCP (platform_owner always may)';

-- Consumer apps that call /api/hub/v1
CREATE TABLE IF NOT EXISTS `hub_consumers` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `public_id` CHAR(36) NOT NULL,
  `slug` VARCHAR(40) NOT NULL,
  `name` VARCHAR(120) NOT NULL,
  `status` ENUM('active','disabled') NOT NULL DEFAULT 'active',
  `allowed_providers` JSON NOT NULL,
  `retention_days` SMALLINT UNSIGNED NOT NULL DEFAULT 90,
  `webhook_url` VARCHAR(500) DEFAULT NULL,
  `webhook_secret_enc` VARBINARY(512) DEFAULT NULL,
  `webhook_secret_key_id` VARCHAR(16) DEFAULT NULL,
  `rate_limit_per_hour` INT UNSIGNED NOT NULL DEFAULT 120,
  `created_by_admin_id` INT UNSIGNED DEFAULT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_hub_consumers_public` (`public_id`),
  UNIQUE KEY `uq_hub_consumers_slug` (`slug`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- API keys (only the SHA-256 is stored; the key is shown once)
CREATE TABLE IF NOT EXISTS `hub_api_keys` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `public_id` CHAR(36) NOT NULL,
  `consumer_id` INT UNSIGNED NOT NULL,
  `label` VARCHAR(80) NOT NULL DEFAULT '',
  `key_prefix` VARCHAR(20) NOT NULL,
  `key_hash` CHAR(64) NOT NULL,
  `scopes` JSON NOT NULL,
  `environment` ENUM('live','test') NOT NULL DEFAULT 'live',
  `last_used_at` DATETIME DEFAULT NULL,
  `last_used_ip` VARCHAR(45) DEFAULT NULL,
  `expires_at` DATETIME DEFAULT NULL,
  `revoked_at` DATETIME DEFAULT NULL,
  `created_by_admin_id` INT UNSIGNED DEFAULT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_hub_keys_public` (`public_id`),
  UNIQUE KEY `uq_hub_keys_hash` (`key_hash`),
  KEY `idx_hub_keys_consumer` (`consumer_id`),
  CONSTRAINT `fk_hub_keys_consumer` FOREIGN KEY (`consumer_id`) REFERENCES `hub_consumers` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- What a job is about. Vehicles are shared (consumer_id NULL, unique VIN).
-- Consumer (person) subjects arrive with the credit providers; columns exist now so
-- that phase needs no structural change.
CREATE TABLE IF NOT EXISTS `hub_subjects` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `public_id` CHAR(36) NOT NULL,
  `consumer_id` INT UNSIGNED DEFAULT NULL,
  `subject_type` ENUM('vehicle','consumer') NOT NULL,
  `vin` CHAR(17) DEFAULT NULL,
  `external_ref` VARCHAR(120) DEFAULT NULL,
  `pii_enc` VARBINARY(4096) DEFAULT NULL,
  `pii_key_id` VARCHAR(16) DEFAULT NULL,
  `pii_lookup_hash` CHAR(64) DEFAULT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  `deleted_at` DATETIME DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_hub_subjects_public` (`public_id`),
  UNIQUE KEY `uq_hub_subjects_vin` (`vin`),
  UNIQUE KEY `uq_hub_subjects_ext` (`consumer_id`, `external_ref`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Stored pulls. Data is AES-256-GCM encrypted (iv|tag|ciphertext); summary holds
-- non-sensitive signals only. Data only (no files) per decision A1.
CREATE TABLE IF NOT EXISTS `hub_reports` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `public_id` CHAR(36) NOT NULL,
  `provider` VARCHAR(24) NOT NULL,
  `kind` VARCHAR(40) NOT NULL,
  `schema_version` VARCHAR(48) NOT NULL,
  `subject_id` INT UNSIGNED NOT NULL,
  `vin` CHAR(17) DEFAULT NULL,
  `report_date` DATETIME DEFAULT NULL,
  `captured_at` DATETIME NOT NULL,
  `captured_by_agent_id` VARCHAR(80) DEFAULT NULL,
  `captured_by_admin_id` INT UNSIGNED DEFAULT NULL,
  `source` ENUM('agent_browser','manual_entry') NOT NULL DEFAULT 'agent_browser',
  `data_enc` MEDIUMBLOB DEFAULT NULL,
  `data_key_id` VARCHAR(16) DEFAULT NULL,
  `summary_json` JSON DEFAULT NULL,
  `shareable` TINYINT(1) NOT NULL DEFAULT 0,
  `purge_after` DATETIME NOT NULL,
  `status` ENUM('ready','purged') NOT NULL DEFAULT 'ready',
  `purged_at` DATETIME DEFAULT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_hub_reports_public` (`public_id`),
  KEY `idx_hub_reports_vin` (`provider`, `vin`, `captured_at`),
  KEY `idx_hub_reports_subject` (`subject_id`, `captured_at`),
  KEY `idx_hub_reports_purge` (`status`, `purge_after`),
  CONSTRAINT `fk_hub_reports_subject` FOREIGN KEY (`subject_id`) REFERENCES `hub_subjects` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- The queue worked by the Mac agent
CREATE TABLE IF NOT EXISTS `hub_jobs` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `public_id` CHAR(36) NOT NULL,
  `consumer_id` INT UNSIGNED NOT NULL,
  `api_key_id` INT UNSIGNED DEFAULT NULL,
  `subject_id` INT UNSIGNED NOT NULL,
  `provider` VARCHAR(24) NOT NULL,
  `kind` VARCHAR(40) NOT NULL,
  `environment` ENUM('live','test') NOT NULL DEFAULT 'live',
  `external_ref` VARCHAR(120) DEFAULT NULL,
  `params_json` JSON DEFAULT NULL,
  `callback_url` VARCHAR(500) DEFAULT NULL,
  `idempotency_key` VARCHAR(120) DEFAULT NULL,
  `request_hash` CHAR(64) DEFAULT NULL,
  `status` ENUM('queued','claimed','completed','failed','cancelled','expired') NOT NULL DEFAULT 'queued',
  `priority` TINYINT UNSIGNED NOT NULL DEFAULT 5,
  `attempts` TINYINT UNSIGNED NOT NULL DEFAULT 0,
  `max_attempts` TINYINT UNSIGNED NOT NULL DEFAULT 3,
  `lease_agent_id` VARCHAR(80) DEFAULT NULL,
  `lease_token_hash` CHAR(64) DEFAULT NULL,
  `lease_expires_at` DATETIME DEFAULT NULL,
  `version` INT UNSIGNED NOT NULL DEFAULT 0,
  `error_code` VARCHAR(48) DEFAULT NULL,
  `error_message` VARCHAR(500) DEFAULT NULL,
  `retryable` TINYINT(1) DEFAULT NULL,
  `report_id` INT UNSIGNED DEFAULT NULL,
  `requested_at` DATETIME NOT NULL,
  `claimed_at` DATETIME DEFAULT NULL,
  `completed_at` DATETIME DEFAULT NULL,
  `deadline_at` DATETIME NOT NULL,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_hub_jobs_public` (`public_id`),
  UNIQUE KEY `uq_hub_jobs_idem` (`consumer_id`, `idempotency_key`),
  KEY `idx_hub_jobs_queue` (`status`, `environment`, `provider`, `priority`, `requested_at`),
  KEY `idx_hub_jobs_subject` (`subject_id`),
  KEY `idx_hub_jobs_consumer` (`consumer_id`, `requested_at`),
  CONSTRAINT `fk_hub_jobs_consumer` FOREIGN KEY (`consumer_id`) REFERENCES `hub_consumers` (`id`),
  CONSTRAINT `fk_hub_jobs_subject` FOREIGN KEY (`subject_id`) REFERENCES `hub_subjects` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Which consumer requested (and therefore owns retention for) a report
CREATE TABLE IF NOT EXISTS `hub_report_access` (
  `report_id` INT UNSIGNED NOT NULL,
  `consumer_id` INT UNSIGNED NOT NULL,
  `job_id` INT UNSIGNED DEFAULT NULL,
  `granted_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`report_id`, `consumer_id`),
  KEY `idx_hub_access_consumer` (`consumer_id`),
  CONSTRAINT `fk_hub_access_report` FOREIGN KEY (`report_id`) REFERENCES `hub_reports` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_hub_access_consumer` FOREIGN KEY (`consumer_id`) REFERENCES `hub_consumers` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Transactional outbox for signed webhooks
CREATE TABLE IF NOT EXISTS `hub_outbox` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `public_id` CHAR(36) NOT NULL,
  `consumer_id` INT UNSIGNED NOT NULL,
  `target_url` VARCHAR(500) NOT NULL,
  `event` VARCHAR(40) NOT NULL,
  `job_id` INT UNSIGNED DEFAULT NULL,
  `report_id` INT UNSIGNED DEFAULT NULL,
  `payload_json` JSON NOT NULL,
  `attempt` TINYINT UNSIGNED NOT NULL DEFAULT 0,
  `next_attempt_at` DATETIME NOT NULL,
  `status` ENUM('pending','delivered','dead') NOT NULL DEFAULT 'pending',
  `last_status_code` SMALLINT DEFAULT NULL,
  `last_error` VARCHAR(300) DEFAULT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `delivered_at` DATETIME DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_hub_outbox_public` (`public_id`),
  KEY `idx_hub_outbox_due` (`status`, `next_attempt_at`),
  CONSTRAINT `fk_hub_outbox_consumer` FOREIGN KEY (`consumer_id`) REFERENCES `hub_consumers` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Mac agents (heartbeat + provider session status)
CREATE TABLE IF NOT EXISTS `hub_agents` (
  `agent_id` VARCHAR(80) NOT NULL,
  `admin_id` INT UNSIGNED DEFAULT NULL,
  `label` VARCHAR(120) DEFAULT NULL,
  `last_seen_at` DATETIME NOT NULL,
  `sessions_json` JSON DEFAULT NULL,
  `current_job_id` INT UNSIGNED DEFAULT NULL,
  `app_version` VARCHAR(40) DEFAULT NULL,
  PRIMARY KEY (`agent_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Append-only audit (never PII or report data)
CREATE TABLE IF NOT EXISTS `hub_events` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `actor_type` ENUM('consumer','agent','admin','system') NOT NULL,
  `actor_id` VARCHAR(80) DEFAULT NULL,
  `action` VARCHAR(48) NOT NULL,
  `consumer_id` INT UNSIGNED DEFAULT NULL,
  `job_id` INT UNSIGNED DEFAULT NULL,
  `report_id` INT UNSIGNED DEFAULT NULL,
  `ip` VARCHAR(45) DEFAULT NULL,
  `meta_json` JSON DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_hub_events_at` (`at`),
  KEY `idx_hub_events_job` (`job_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Per-consumer hourly request counters (DB-backed; serverless has no shared memory)
CREATE TABLE IF NOT EXISTS `hub_rate_counters` (
  `consumer_id` INT UNSIGNED NOT NULL,
  `window_start` DATETIME NOT NULL,
  `count` INT UNSIGNED NOT NULL DEFAULT 0,
  PRIMARY KEY (`consumer_id`, `window_start`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
