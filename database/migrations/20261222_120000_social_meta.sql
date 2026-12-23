-- Social module (phase 1): client workspaces, connected Meta accounts (Facebook Pages +
-- Instagram professional accounts), posts and the publish queue.
-- Network columns are VARCHAR so TikTok / LinkedIn / YouTube can be added later without ALTERs.
-- Idempotent (IF NOT EXISTS) so it can be re-run safely.

CREATE TABLE IF NOT EXISTS `social_workspaces` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `public_id` CHAR(36) NOT NULL,
  `name` VARCHAR(120) NOT NULL,
  `require_approval` TINYINT(1) NOT NULL DEFAULT 1,
  `timezone` VARCHAR(64) NOT NULL DEFAULT 'America/Mexico_City',
  `created_by_admin_id` INT UNSIGNED DEFAULT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_social_workspaces_public` (`public_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Who may use a workspace. Platform owners see every workspace.
CREATE TABLE IF NOT EXISTS `social_workspace_members` (
  `workspace_id` INT UNSIGNED NOT NULL,
  `admin_id` INT UNSIGNED NOT NULL,
  `role` ENUM('owner','editor','viewer') NOT NULL DEFAULT 'editor',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`workspace_id`, `admin_id`),
  KEY `idx_social_members_admin` (`admin_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- One row per publishable account. Tokens are AES-256-GCM sealed (SOCIAL_KEYS_JSON).
CREATE TABLE IF NOT EXISTS `social_accounts` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `public_id` CHAR(36) NOT NULL,
  `workspace_id` INT UNSIGNED NOT NULL,
  `network` VARCHAR(20) NOT NULL COMMENT 'facebook | instagram',
  `external_id` VARCHAR(64) NOT NULL,
  `parent_external_id` VARCHAR(64) DEFAULT NULL COMMENT 'Instagram: the linked Facebook Page id',
  `name` VARCHAR(255) NOT NULL DEFAULT '',
  `username` VARCHAR(255) DEFAULT NULL,
  `picture_url` VARCHAR(1024) DEFAULT NULL,
  `token_enc` VARBINARY(4096) DEFAULT NULL,
  `token_key_id` VARCHAR(16) DEFAULT NULL,
  `token_expires_at` DATETIME DEFAULT NULL COMMENT 'NULL = Page token without expiry',
  `scopes_json` JSON DEFAULT NULL,
  `status` ENUM('active','reconnect_required','disconnected') NOT NULL DEFAULT 'active',
  `last_error` VARCHAR(500) DEFAULT NULL,
  `connected_by_admin_id` INT UNSIGNED DEFAULT NULL,
  `last_checked_at` DATETIME DEFAULT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_social_accounts_public` (`public_id`),
  UNIQUE KEY `uq_social_accounts_ext` (`workspace_id`, `network`, `external_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `social_posts` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `public_id` CHAR(36) NOT NULL,
  `workspace_id` INT UNSIGNED NOT NULL,
  `post_type` VARCHAR(20) NOT NULL COMMENT 'post | carousel | reel | story',
  `caption` TEXT,
  `link_url` VARCHAR(1024) DEFAULT NULL,
  `status` ENUM('draft','pending_approval','scheduled','publishing','published','partially_failed','failed','canceled') NOT NULL DEFAULT 'draft',
  `scheduled_at` DATETIME DEFAULT NULL COMMENT 'UTC',
  `created_by_admin_id` INT UNSIGNED DEFAULT NULL,
  `approved_by_admin_id` INT UNSIGNED DEFAULT NULL,
  `approved_at` DATETIME DEFAULT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_social_posts_public` (`public_id`),
  KEY `idx_social_posts_ws_sched` (`workspace_id`, `scheduled_at`),
  KEY `idx_social_posts_status` (`status`, `scheduled_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Ordered media for a post (Meta fetches these public URLs).
CREATE TABLE IF NOT EXISTS `social_post_media` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `post_id` INT UNSIGNED NOT NULL,
  `position` SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  `kind` ENUM('image','video') NOT NULL,
  `url` VARCHAR(1024) NOT NULL,
  `mime_type` VARCHAR(100) DEFAULT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_social_media_post` (`post_id`, `position`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- One publish unit per (post, account). The cron worker drives this state machine.
CREATE TABLE IF NOT EXISTS `social_post_targets` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `post_id` INT UNSIGNED NOT NULL,
  `account_id` INT UNSIGNED NOT NULL,
  `status` ENUM('pending','processing','published','failed','canceled') NOT NULL DEFAULT 'pending',
  `container_id` VARCHAR(64) DEFAULT NULL COMMENT 'Instagram container / Facebook upload session',
  `remote_id` VARCHAR(64) DEFAULT NULL,
  `permalink` VARCHAR(1024) DEFAULT NULL,
  `attempts` SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  `next_attempt_at` DATETIME DEFAULT NULL,
  `locked_until` DATETIME DEFAULT NULL,
  `last_error` VARCHAR(500) DEFAULT NULL,
  `published_at` DATETIME DEFAULT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_social_targets_post_account` (`post_id`, `account_id`),
  KEY `idx_social_targets_due` (`status`, `next_attempt_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Append-only log of every Graph API step (debugging + support).
CREATE TABLE IF NOT EXISTS `social_publish_log` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `target_id` INT UNSIGNED NOT NULL,
  `at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `step` VARCHAR(40) NOT NULL,
  `ok` TINYINT(1) NOT NULL DEFAULT 1,
  `detail` VARCHAR(1000) DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_social_log_target` (`target_id`, `at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
