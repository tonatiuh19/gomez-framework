-- CRM foundation: staff auth (OTP), team roles, configurable workflows, robust tasks
-- Decisions: /admin, OTP email, 30d+remember device, platform_owner|admin,
-- configurable workflows, Jira-class tasks, AG Grid later, discovery→task auto-create

-- ─── Team / auth ────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS `admins` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `email` VARCHAR(255) NOT NULL,
  `first_name` VARCHAR(100) NOT NULL,
  `last_name` VARCHAR(100) NOT NULL,
  `phone` VARCHAR(32) DEFAULT NULL,
  `role` ENUM('platform_owner','admin') NOT NULL DEFAULT 'admin',
  `status` ENUM('active','inactive','suspended') NOT NULL DEFAULT 'active',
  `preferred_language` ENUM('en','es') NOT NULL DEFAULT 'en',
  `timezone` VARCHAR(64) NOT NULL DEFAULT 'America/Mexico_City',
  `avatar_url` VARCHAR(500) DEFAULT NULL,
  `notification_prefs_json` JSON DEFAULT NULL,
  `last_login_at` DATETIME DEFAULT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_admins_email` (`email`),
  KEY `idx_admins_status` (`status`),
  KEY `idx_admins_role` (`role`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `admin_otp_codes` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `admin_id` INT UNSIGNED NOT NULL,
  `code_hash` VARCHAR(255) NOT NULL,
  `purpose` ENUM('login','email_verify') NOT NULL DEFAULT 'login',
  `expires_at` DATETIME NOT NULL,
  `consumed_at` DATETIME DEFAULT NULL,
  `attempts` TINYINT UNSIGNED NOT NULL DEFAULT 0,
  `ip_address` VARCHAR(45) DEFAULT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_admin_otp_admin` (`admin_id`),
  KEY `idx_admin_otp_expires` (`expires_at`),
  CONSTRAINT `fk_admin_otp_admin`
    FOREIGN KEY (`admin_id`) REFERENCES `admins` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `admin_sessions` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `admin_id` INT UNSIGNED NOT NULL,
  `token_hash` VARCHAR(255) NOT NULL,
  `is_active` TINYINT(1) NOT NULL DEFAULT 1,
  `remember_device` TINYINT(1) NOT NULL DEFAULT 0,
  `ip_address` VARCHAR(45) DEFAULT NULL,
  `user_agent` VARCHAR(500) DEFAULT NULL,
  `expires_at` DATETIME NOT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_admin_sessions_token` (`token_hash`),
  KEY `idx_admin_sessions_admin` (`admin_id`),
  KEY `idx_admin_sessions_active` (`is_active`),
  KEY `idx_admin_sessions_expires` (`expires_at`),
  CONSTRAINT `fk_admin_sessions_admin`
    FOREIGN KEY (`admin_id`) REFERENCES `admins` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `admin_trusted_devices` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `admin_id` INT UNSIGNED NOT NULL,
  `device_token_hash` VARCHAR(255) NOT NULL,
  `label` VARCHAR(120) DEFAULT NULL,
  `ip_address` VARCHAR(45) DEFAULT NULL,
  `user_agent` VARCHAR(500) DEFAULT NULL,
  `last_used_at` DATETIME DEFAULT NULL,
  `expires_at` DATETIME NOT NULL,
  `revoked_at` DATETIME DEFAULT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_trusted_device_token` (`device_token_hash`),
  KEY `idx_trusted_devices_admin` (`admin_id`),
  CONSTRAINT `fk_trusted_devices_admin`
    FOREIGN KEY (`admin_id`) REFERENCES `admins` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO `admins` (
  `email`, `first_name`, `last_name`, `role`, `status`, `preferred_language`
) VALUES (
  'alex@go-mez.com', 'Alex', 'Gomez', 'platform_owner', 'active', 'en'
)
ON DUPLICATE KEY UPDATE
  `first_name` = VALUES(`first_name`),
  `last_name` = VALUES(`last_name`),
  `role` = VALUES(`role`),
  `status` = VALUES(`status`);

-- ─── Configurable workflows (6C) ────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS `crm_workflows` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `public_id` CHAR(36) NOT NULL,
  `name` VARCHAR(120) NOT NULL,
  `slug` VARCHAR(80) NOT NULL,
  `description` TEXT DEFAULT NULL,
  `is_default` TINYINT(1) NOT NULL DEFAULT 0,
  `is_active` TINYINT(1) NOT NULL DEFAULT 1,
  `created_by_admin_id` INT UNSIGNED DEFAULT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_crm_workflows_public` (`public_id`),
  UNIQUE KEY `uq_crm_workflows_slug` (`slug`),
  CONSTRAINT `fk_crm_workflows_creator`
    FOREIGN KEY (`created_by_admin_id`) REFERENCES `admins` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `crm_workflow_statuses` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `workflow_id` INT UNSIGNED NOT NULL,
  `key_slug` VARCHAR(64) NOT NULL,
  `name` VARCHAR(120) NOT NULL,
  `category` ENUM('triage','active','done') NOT NULL DEFAULT 'active',
  `color` VARCHAR(32) DEFAULT NULL,
  `sort_order` INT NOT NULL DEFAULT 0,
  `is_initial` TINYINT(1) NOT NULL DEFAULT 0,
  `is_terminal` TINYINT(1) NOT NULL DEFAULT 0,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_workflow_status_key` (`workflow_id`, `key_slug`),
  KEY `idx_workflow_status_order` (`workflow_id`, `sort_order`),
  CONSTRAINT `fk_workflow_status_workflow`
    FOREIGN KEY (`workflow_id`) REFERENCES `crm_workflows` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `crm_workflow_transitions` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `workflow_id` INT UNSIGNED NOT NULL,
  `from_status_id` INT UNSIGNED NOT NULL,
  `to_status_id` INT UNSIGNED NOT NULL,
  `name` VARCHAR(120) DEFAULT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_workflow_transition` (`workflow_id`, `from_status_id`, `to_status_id`),
  CONSTRAINT `fk_wf_tr_workflow`
    FOREIGN KEY (`workflow_id`) REFERENCES `crm_workflows` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_wf_tr_from`
    FOREIGN KEY (`from_status_id`) REFERENCES `crm_workflow_statuses` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_wf_tr_to`
    FOREIGN KEY (`to_status_id`) REFERENCES `crm_workflow_statuses` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Seed default workflow (IDs assumed fresh install; use name lookups in app if needed)
INSERT INTO `crm_workflows` (`public_id`, `name`, `slug`, `description`, `is_default`, `is_active`)
SELECT UUID(), 'Default delivery', 'default', 'Standard Gomez Framework task workflow', 1, 1
FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM `crm_workflows` WHERE `slug` = 'default');

-- Seed statuses with explicit literals (avoid collation mismatch on derived UNION)
INSERT INTO `crm_workflow_statuses` (`workflow_id`, `key_slug`, `name`, `category`, `color`, `sort_order`, `is_initial`, `is_terminal`)
SELECT w.id, 'backlog', 'Backlog', 'triage', '#64748b', 10, 1, 0 FROM `crm_workflows` w WHERE w.slug = 'default'
  AND NOT EXISTS (SELECT 1 FROM `crm_workflow_statuses` s WHERE s.workflow_id = w.id AND s.key_slug = 'backlog');
INSERT INTO `crm_workflow_statuses` (`workflow_id`, `key_slug`, `name`, `category`, `color`, `sort_order`, `is_initial`, `is_terminal`)
SELECT w.id, 'todo', 'To do', 'triage', '#94a3b8', 20, 0, 0 FROM `crm_workflows` w WHERE w.slug = 'default'
  AND NOT EXISTS (SELECT 1 FROM `crm_workflow_statuses` s WHERE s.workflow_id = w.id AND s.key_slug = 'todo');
INSERT INTO `crm_workflow_statuses` (`workflow_id`, `key_slug`, `name`, `category`, `color`, `sort_order`, `is_initial`, `is_terminal`)
SELECT w.id, 'in_progress', 'In progress', 'active', '#C9A24B', 30, 0, 0 FROM `crm_workflows` w WHERE w.slug = 'default'
  AND NOT EXISTS (SELECT 1 FROM `crm_workflow_statuses` s WHERE s.workflow_id = w.id AND s.key_slug = 'in_progress');
INSERT INTO `crm_workflow_statuses` (`workflow_id`, `key_slug`, `name`, `category`, `color`, `sort_order`, `is_initial`, `is_terminal`)
SELECT w.id, 'in_review', 'In review', 'active', '#3b82f6', 40, 0, 0 FROM `crm_workflows` w WHERE w.slug = 'default'
  AND NOT EXISTS (SELECT 1 FROM `crm_workflow_statuses` s WHERE s.workflow_id = w.id AND s.key_slug = 'in_review');
INSERT INTO `crm_workflow_statuses` (`workflow_id`, `key_slug`, `name`, `category`, `color`, `sort_order`, `is_initial`, `is_terminal`)
SELECT w.id, 'blocked', 'Blocked', 'active', '#ef4444', 50, 0, 0 FROM `crm_workflows` w WHERE w.slug = 'default'
  AND NOT EXISTS (SELECT 1 FROM `crm_workflow_statuses` s WHERE s.workflow_id = w.id AND s.key_slug = 'blocked');
INSERT INTO `crm_workflow_statuses` (`workflow_id`, `key_slug`, `name`, `category`, `color`, `sort_order`, `is_initial`, `is_terminal`)
SELECT w.id, 'done', 'Done', 'done', '#22c55e', 60, 0, 1 FROM `crm_workflows` w WHERE w.slug = 'default'
  AND NOT EXISTS (SELECT 1 FROM `crm_workflow_statuses` s WHERE s.workflow_id = w.id AND s.key_slug = 'done');
INSERT INTO `crm_workflow_statuses` (`workflow_id`, `key_slug`, `name`, `category`, `color`, `sort_order`, `is_initial`, `is_terminal`)
SELECT w.id, 'cancelled', 'Cancelled', 'done', '#78716c', 70, 0, 1 FROM `crm_workflows` w WHERE w.slug = 'default'
  AND NOT EXISTS (SELECT 1 FROM `crm_workflow_statuses` s WHERE s.workflow_id = w.id AND s.key_slug = 'cancelled');

-- Allow all non-terminal → any other (except self)
INSERT INTO `crm_workflow_transitions` (`workflow_id`, `from_status_id`, `to_status_id`, `name`)
SELECT w.id, a.id, b.id, CONCAT(a.name, ' → ', b.name)
FROM `crm_workflows` w
JOIN `crm_workflow_statuses` a ON a.workflow_id = w.id
JOIN `crm_workflow_statuses` b ON b.workflow_id = w.id AND a.id <> b.id
WHERE w.slug = 'default'
  AND a.is_terminal = 0
  AND NOT EXISTS (
    SELECT 1 FROM `crm_workflow_transitions` t
    WHERE t.workflow_id = w.id AND t.from_status_id = a.id AND t.to_status_id = b.id
  );

-- Reopen paths from terminal statuses
INSERT INTO `crm_workflow_transitions` (`workflow_id`, `from_status_id`, `to_status_id`, `name`)
SELECT w.id, a.id, b.id, CONCAT('Reopen → ', b.name)
FROM `crm_workflows` w
JOIN `crm_workflow_statuses` a ON a.workflow_id = w.id AND a.is_terminal = 1
JOIN `crm_workflow_statuses` b ON b.workflow_id = w.id AND b.key_slug IN ('todo', 'in_progress')
WHERE w.slug = 'default'
  AND NOT EXISTS (
    SELECT 1 FROM `crm_workflow_transitions` t
    WHERE t.workflow_id = w.id AND t.from_status_id = a.id AND t.to_status_id = b.id
  );

-- ─── Tasks (7A+C) ───────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS `crm_task_key_seq` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `prefix` VARCHAR(16) NOT NULL DEFAULT 'GF',
  `next_number` INT UNSIGNED NOT NULL DEFAULT 1,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_task_key_prefix` (`prefix`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO `crm_task_key_seq` (`prefix`, `next_number`)
VALUES ('GF', 1)
ON DUPLICATE KEY UPDATE `prefix` = VALUES(`prefix`);

CREATE TABLE IF NOT EXISTS `crm_labels` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `slug` VARCHAR(64) NOT NULL,
  `name` VARCHAR(120) NOT NULL,
  `color` VARCHAR(32) DEFAULT '#C9A24B',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_crm_labels_slug` (`slug`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `crm_tasks` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `public_id` CHAR(36) NOT NULL,
  `task_key` VARCHAR(32) NOT NULL,
  `title` VARCHAR(255) NOT NULL,
  `description` MEDIUMTEXT DEFAULT NULL,
  `extra_notes` MEDIUMTEXT DEFAULT NULL,
  `workflow_id` INT UNSIGNED NOT NULL,
  `status_id` INT UNSIGNED NOT NULL,
  `priority` ENUM('none','low','medium','high','urgent') NOT NULL DEFAULT 'medium',
  `assignee_admin_id` INT UNSIGNED DEFAULT NULL,
  `reporter_admin_id` INT UNSIGNED DEFAULT NULL,
  `parent_task_id` BIGINT UNSIGNED DEFAULT NULL,
  `due_at` DATETIME DEFAULT NULL,
  `start_at` DATETIME DEFAULT NULL,
  `completed_at` DATETIME DEFAULT NULL,
  `cancelled_at` DATETIME DEFAULT NULL,
  `blocked_reason` VARCHAR(500) DEFAULT NULL,
  `estimate_minutes` INT UNSIGNED DEFAULT NULL,
  `visibility` ENUM('internal','client_portal') NOT NULL DEFAULT 'internal',
  `source` ENUM('manual','discovery','reminder_flow','api','mcp','calendar') NOT NULL DEFAULT 'manual',
  `source_ref` VARCHAR(64) DEFAULT NULL,
  `version` INT UNSIGNED NOT NULL DEFAULT 1,
  `sort_order` INT NOT NULL DEFAULT 0,
  `deleted_at` DATETIME DEFAULT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_crm_tasks_public` (`public_id`),
  UNIQUE KEY `uq_crm_tasks_key` (`task_key`),
  KEY `idx_crm_tasks_status` (`status_id`),
  KEY `idx_crm_tasks_assignee_due` (`assignee_admin_id`, `due_at`),
  KEY `idx_crm_tasks_workflow` (`workflow_id`),
  KEY `idx_crm_tasks_source` (`source`, `source_ref`),
  KEY `idx_crm_tasks_deleted` (`deleted_at`),
  CONSTRAINT `fk_crm_tasks_workflow`
    FOREIGN KEY (`workflow_id`) REFERENCES `crm_workflows` (`id`),
  CONSTRAINT `fk_crm_tasks_status`
    FOREIGN KEY (`status_id`) REFERENCES `crm_workflow_statuses` (`id`),
  CONSTRAINT `fk_crm_tasks_assignee`
    FOREIGN KEY (`assignee_admin_id`) REFERENCES `admins` (`id`) ON DELETE SET NULL,
  CONSTRAINT `fk_crm_tasks_reporter`
    FOREIGN KEY (`reporter_admin_id`) REFERENCES `admins` (`id`) ON DELETE SET NULL,
  CONSTRAINT `fk_crm_tasks_parent`
    FOREIGN KEY (`parent_task_id`) REFERENCES `crm_tasks` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `crm_task_labels` (
  `task_id` BIGINT UNSIGNED NOT NULL,
  `label_id` INT UNSIGNED NOT NULL,
  PRIMARY KEY (`task_id`, `label_id`),
  CONSTRAINT `fk_task_labels_task`
    FOREIGN KEY (`task_id`) REFERENCES `crm_tasks` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_task_labels_label`
    FOREIGN KEY (`label_id`) REFERENCES `crm_labels` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `crm_task_watchers` (
  `task_id` BIGINT UNSIGNED NOT NULL,
  `admin_id` INT UNSIGNED NOT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`task_id`, `admin_id`),
  CONSTRAINT `fk_task_watchers_task`
    FOREIGN KEY (`task_id`) REFERENCES `crm_tasks` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_task_watchers_admin`
    FOREIGN KEY (`admin_id`) REFERENCES `admins` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `crm_task_checklist_items` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `task_id` BIGINT UNSIGNED NOT NULL,
  `title` VARCHAR(500) NOT NULL,
  `is_done` TINYINT(1) NOT NULL DEFAULT 0,
  `required` TINYINT(1) NOT NULL DEFAULT 0,
  `sort_order` INT NOT NULL DEFAULT 0,
  `done_at` DATETIME DEFAULT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_checklist_task` (`task_id`, `sort_order`),
  CONSTRAINT `fk_checklist_task`
    FOREIGN KEY (`task_id`) REFERENCES `crm_tasks` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `crm_task_comments` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `task_id` BIGINT UNSIGNED NOT NULL,
  `author_admin_id` INT UNSIGNED NOT NULL,
  `body` MEDIUMTEXT NOT NULL,
  `visibility` ENUM('internal','client_portal') NOT NULL DEFAULT 'internal',
  `edited_at` DATETIME DEFAULT NULL,
  `deleted_at` DATETIME DEFAULT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_task_comments_task` (`task_id`),
  CONSTRAINT `fk_task_comments_task`
    FOREIGN KEY (`task_id`) REFERENCES `crm_tasks` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_task_comments_author`
    FOREIGN KEY (`author_admin_id`) REFERENCES `admins` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `crm_task_events` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `task_id` BIGINT UNSIGNED NOT NULL,
  `actor_admin_id` INT UNSIGNED DEFAULT NULL,
  `event_type` VARCHAR(64) NOT NULL,
  `payload_json` JSON DEFAULT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_task_events_task` (`task_id`, `id`),
  CONSTRAINT `fk_task_events_task`
    FOREIGN KEY (`task_id`) REFERENCES `crm_tasks` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_task_events_actor`
    FOREIGN KEY (`actor_admin_id`) REFERENCES `admins` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `crm_task_links` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `task_id` BIGINT UNSIGNED NOT NULL,
  `entity_type` VARCHAR(64) NOT NULL,
  `entity_id` VARCHAR(64) NOT NULL,
  `link_role` VARCHAR(32) NOT NULL DEFAULT 'about',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_task_link` (`task_id`, `entity_type`, `entity_id`, `link_role`),
  KEY `idx_task_links_entity` (`entity_type`, `entity_id`),
  CONSTRAINT `fk_task_links_task`
    FOREIGN KEY (`task_id`) REFERENCES `crm_tasks` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `crm_task_dependencies` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `task_id` BIGINT UNSIGNED NOT NULL,
  `depends_on_task_id` BIGINT UNSIGNED NOT NULL,
  `dep_type` ENUM('blocks','blocked_by','relates') NOT NULL DEFAULT 'blocks',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_task_dep` (`task_id`, `depends_on_task_id`, `dep_type`),
  CONSTRAINT `fk_task_dep_task`
    FOREIGN KEY (`task_id`) REFERENCES `crm_tasks` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_task_dep_depends`
    FOREIGN KEY (`depends_on_task_id`) REFERENCES `crm_tasks` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `crm_custom_field_defs` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `public_id` CHAR(36) NOT NULL,
  `key_slug` VARCHAR(64) NOT NULL,
  `name` VARCHAR(120) NOT NULL,
  `field_type` ENUM('text','number','date','select','multi_select','checkbox','url') NOT NULL DEFAULT 'text',
  `options_json` JSON DEFAULT NULL,
  `is_required` TINYINT(1) NOT NULL DEFAULT 0,
  `sort_order` INT NOT NULL DEFAULT 0,
  `is_active` TINYINT(1) NOT NULL DEFAULT 1,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_custom_field_public` (`public_id`),
  UNIQUE KEY `uq_custom_field_slug` (`key_slug`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `crm_task_custom_values` (
  `task_id` BIGINT UNSIGNED NOT NULL,
  `field_id` INT UNSIGNED NOT NULL,
  `value_json` JSON DEFAULT NULL,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`task_id`, `field_id`),
  CONSTRAINT `fk_task_cf_task`
    FOREIGN KEY (`task_id`) REFERENCES `crm_tasks` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_task_cf_field`
    FOREIGN KEY (`field_id`) REFERENCES `crm_custom_field_defs` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `crm_time_entries` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `public_id` CHAR(36) NOT NULL,
  `task_id` BIGINT UNSIGNED NOT NULL,
  `admin_id` INT UNSIGNED NOT NULL,
  `minutes` INT UNSIGNED NOT NULL,
  `note` VARCHAR(500) DEFAULT NULL,
  `worked_on` DATE DEFAULT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_time_entry_public` (`public_id`),
  KEY `idx_time_entries_task` (`task_id`),
  CONSTRAINT `fk_time_entries_task`
    FOREIGN KEY (`task_id`) REFERENCES `crm_tasks` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_time_entries_admin`
    FOREIGN KEY (`admin_id`) REFERENCES `admins` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Calendar events foundation (11A+C — recurrence fields ready)
CREATE TABLE IF NOT EXISTS `crm_calendar_events` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `public_id` CHAR(36) NOT NULL,
  `title` VARCHAR(255) NOT NULL,
  `description` TEXT DEFAULT NULL,
  `event_type` ENUM('staff','meeting','deadline','other') NOT NULL DEFAULT 'staff',
  `starts_at` DATETIME NOT NULL,
  `ends_at` DATETIME DEFAULT NULL,
  `all_day` TINYINT(1) NOT NULL DEFAULT 0,
  `timezone` VARCHAR(64) NOT NULL DEFAULT 'America/Mexico_City',
  `rrule` VARCHAR(500) DEFAULT NULL COMMENT 'iCal RRULE when recurring',
  `rrule_until` DATETIME DEFAULT NULL,
  `organizer_admin_id` INT UNSIGNED DEFAULT NULL,
  `task_id` BIGINT UNSIGNED DEFAULT NULL,
  `created_by_admin_id` INT UNSIGNED DEFAULT NULL,
  `deleted_at` DATETIME DEFAULT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_cal_events_public` (`public_id`),
  KEY `idx_cal_events_range` (`starts_at`, `ends_at`),
  KEY `idx_cal_events_task` (`task_id`),
  CONSTRAINT `fk_cal_events_organizer`
    FOREIGN KEY (`organizer_admin_id`) REFERENCES `admins` (`id`) ON DELETE SET NULL,
  CONSTRAINT `fk_cal_events_task`
    FOREIGN KEY (`task_id`) REFERENCES `crm_tasks` (`id`) ON DELETE SET NULL,
  CONSTRAINT `fk_cal_events_creator`
    FOREIGN KEY (`created_by_admin_id`) REFERENCES `admins` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `crm_calendar_attendees` (
  `event_id` BIGINT UNSIGNED NOT NULL,
  `admin_id` INT UNSIGNED NOT NULL,
  `rsvp` ENUM('needs_action','accepted','declined','tentative') NOT NULL DEFAULT 'needs_action',
  PRIMARY KEY (`event_id`, `admin_id`),
  CONSTRAINT `fk_cal_att_event`
    FOREIGN KEY (`event_id`) REFERENCES `crm_calendar_events` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_cal_att_admin`
    FOREIGN KEY (`admin_id`) REFERENCES `admins` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
