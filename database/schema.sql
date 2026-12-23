-- Gomez Framework — schema source of truth
-- Always update this file after applying migrations.

CREATE TABLE IF NOT EXISTS `system_settings` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `setting_key` VARCHAR(100) NOT NULL UNIQUE,
  `setting_value` MEDIUMTEXT DEFAULT NULL,
  `description` VARCHAR(500) DEFAULT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Seeded by migration; value is updated by scripts/deploy-prod.ts after each prod deploy.
INSERT INTO `system_settings` (`setting_key`, `setting_value`, `description`)
VALUES (
  'app_version',
  NULL,
  'Current deployed application version shown in the admin settings page.'
)
ON DUPLICATE KEY UPDATE
  `description` = VALUES(`description`);
-- Discovery wizard — normalized intake tables (Platform Requirements Checklist)
-- TiDB Cloud Serverless / MySQL 8.0 compatible

CREATE TABLE IF NOT EXISTS `discovery_submissions` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `public_id` CHAR(36) NOT NULL,
  `resume_token` VARCHAR(64) NOT NULL,
  `resume_token_expires_at` DATETIME NOT NULL,
  `status` ENUM('draft','submitted') NOT NULL DEFAULT 'draft',
  `current_chapter` VARCHAR(40) NOT NULL DEFAULT 'contact',
  `company_name` VARCHAR(255) NOT NULL,
  `contact_name` VARCHAR(255) NOT NULL,
  `contact_email` VARCHAR(255) NOT NULL,
  `contact_phone` VARCHAR(64) DEFAULT NULL,
  `industry` VARCHAR(255) DEFAULT NULL,
  `prepared_for` VARCHAR(255) DEFAULT NULL,
  `target_go_live` VARCHAR(64) DEFAULT NULL,
  `submitted_at` DATETIME DEFAULT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_discovery_public_id` (`public_id`),
  UNIQUE KEY `uq_discovery_resume_token` (`resume_token`),
  KEY `idx_discovery_email` (`contact_email`),
  KEY `idx_discovery_status` (`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `discovery_outcome` (
  `submission_id` INT UNSIGNED NOT NULL,
  `primary_pains` JSON DEFAULT NULL,
  `secondary_pains` JSON DEFAULT NULL,
  `other_pain` VARCHAR(500) DEFAULT NULL,
  `success_90_days` TEXT DEFAULT NULL,
  `day_to_day_owner` VARCHAR(255) DEFAULT NULL,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`submission_id`),
  CONSTRAINT `fk_outcome_submission`
    FOREIGN KEY (`submission_id`) REFERENCES `discovery_submissions` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `discovery_users` (
  `submission_id` INT UNSIGNED NOT NULL,
  `staff_logins` INT DEFAULT NULL,
  `client_logins` INT DEFAULT NULL,
  `partner_logins` INT DEFAULT NULL,
  `roles` JSON DEFAULT NULL,
  `other_role` VARCHAR(255) DEFAULT NULL,
  `role_visibility_notes` TEXT DEFAULT NULL,
  `mobile_needs` JSON DEFAULT NULL,
  `languages` JSON DEFAULT NULL,
  `other_language` VARCHAR(255) DEFAULT NULL,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`submission_id`),
  CONSTRAINT `fk_users_submission`
    FOREIGN KEY (`submission_id`) REFERENCES `discovery_submissions` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `discovery_pipeline` (
  `submission_id` INT UNSIGNED NOT NULL,
  `stages` JSON DEFAULT NULL,
  `all_stages_required` VARCHAR(32) DEFAULT NULL,
  `optional_stages_note` VARCHAR(500) DEFAULT NULL,
  `stage_change_actions` JSON DEFAULT NULL,
  `other_stage_action` VARCHAR(500) DEFAULT NULL,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`submission_id`),
  CONSTRAINT `fk_pipeline_submission`
    FOREIGN KEY (`submission_id`) REFERENCES `discovery_submissions` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `discovery_crm` (
  `submission_id` INT UNSIGNED NOT NULL,
  `people_kinds` JSON DEFAULT NULL,
  `other_people_kind` VARCHAR(255) DEFAULT NULL,
  `pipeline_separate` VARCHAR(32) DEFAULT NULL,
  `duplicate_rules` JSON DEFAULT NULL,
  `source_of_truth` JSON DEFAULT NULL,
  `source_of_truth_detail` VARCHAR(500) DEFAULT NULL,
  `replace_source` VARCHAR(32) DEFAULT NULL,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`submission_id`),
  CONSTRAINT `fk_crm_submission`
    FOREIGN KEY (`submission_id`) REFERENCES `discovery_submissions` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `discovery_messaging` (
  `submission_id` INT UNSIGNED NOT NULL,
  `channels` JSON DEFAULT NULL,
  `other_channel` VARCHAR(255) DEFAULT NULL,
  `message_audiences` JSON DEFAULT NULL,
  `logging_requirement` VARCHAR(64) DEFAULT NULL,
  `staff_lines_count` INT DEFAULT NULL,
  `shared_line_ok` VARCHAR(16) DEFAULT NULL,
  `need_templates` VARCHAR(32) DEFAULT NULL,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`submission_id`),
  CONSTRAINT `fk_messaging_submission`
    FOREIGN KEY (`submission_id`) REFERENCES `discovery_submissions` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `discovery_portals` (
  `submission_id` INT UNSIGNED NOT NULL,
  `portal_types` JSON DEFAULT NULL,
  `login_preference` VARCHAR(64) DEFAULT NULL,
  `portal_features` JSON DEFAULT NULL,
  `other_portal_feature` VARCHAR(500) DEFAULT NULL,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`submission_id`),
  CONSTRAINT `fk_portals_submission`
    FOREIGN KEY (`submission_id`) REFERENCES `discovery_submissions` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `discovery_payments` (
  `submission_id` INT UNSIGNED NOT NULL,
  `payment_needs` JSON DEFAULT NULL,
  `processor_preference` VARCHAR(64) DEFAULT NULL,
  `other_processor` VARCHAR(255) DEFAULT NULL,
  `collections_workflow` VARCHAR(64) DEFAULT NULL,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`submission_id`),
  CONSTRAINT `fk_payments_submission`
    FOREIGN KEY (`submission_id`) REFERENCES `discovery_submissions` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `discovery_documents` (
  `submission_id` INT UNSIGNED NOT NULL,
  `document_types` TEXT DEFAULT NULL,
  `upload_constraints` TEXT DEFAULT NULL,
  `approvals` JSON DEFAULT NULL,
  `existing_storage` JSON DEFAULT NULL,
  `other_storage` VARCHAR(255) DEFAULT NULL,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`submission_id`),
  CONSTRAINT `fk_documents_submission`
    FOREIGN KEY (`submission_id`) REFERENCES `discovery_submissions` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `discovery_scheduling` (
  `submission_id` INT UNSIGNED NOT NULL,
  `scheduling_needs` JSON DEFAULT NULL,
  `reminder_audience` VARCHAR(64) DEFAULT NULL,
  `preferred_timing` VARCHAR(500) DEFAULT NULL,
  `client_ready_meaning` TEXT DEFAULT NULL,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`submission_id`),
  CONSTRAINT `fk_scheduling_submission`
    FOREIGN KEY (`submission_id`) REFERENCES `discovery_submissions` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `discovery_field` (
  `submission_id` INT UNSIGNED NOT NULL,
  `field_needs` JSON DEFAULT NULL,
  `cities_vendors` TEXT DEFAULT NULL,
  `integration_style` JSON DEFAULT NULL,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`submission_id`),
  CONSTRAINT `fk_field_submission`
    FOREIGN KEY (`submission_id`) REFERENCES `discovery_submissions` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `discovery_integrations` (
  `submission_id` INT UNSIGNED NOT NULL,
  `integrations` JSON DEFAULT NULL,
  `other_integration` VARCHAR(500) DEFAULT NULL,
  `credit_vendor_apis` VARCHAR(500) DEFAULT NULL,
  `must_keep_tools` TEXT DEFAULT NULL,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`submission_id`),
  CONSTRAINT `fk_integrations_submission`
    FOREIGN KEY (`submission_id`) REFERENCES `discovery_submissions` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `discovery_reporting` (
  `submission_id` INT UNSIGNED NOT NULL,
  `dashboard_items` JSON DEFAULT NULL,
  `manual_reports` TEXT DEFAULT NULL,
  `ai_interest` JSON DEFAULT NULL,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`submission_id`),
  CONSTRAINT `fk_reporting_submission`
    FOREIGN KEY (`submission_id`) REFERENCES `discovery_submissions` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `discovery_branding` (
  `submission_id` INT UNSIGNED NOT NULL,
  `brand_model` JSON DEFAULT NULL,
  `white_label_industry` VARCHAR(255) DEFAULT NULL,
  `public_website` VARCHAR(64) DEFAULT NULL,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`submission_id`),
  CONSTRAINT `fk_branding_submission`
    FOREIGN KEY (`submission_id`) REFERENCES `discovery_submissions` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `discovery_security` (
  `submission_id` INT UNSIGNED NOT NULL,
  `data_sensitivity` JSON DEFAULT NULL,
  `regulated_detail` VARCHAR(500) DEFAULT NULL,
  `audit_needs` JSON DEFAULT NULL,
  `access_model` VARCHAR(64) DEFAULT NULL,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`submission_id`),
  CONSTRAINT `fk_security_submission`
    FOREIGN KEY (`submission_id`) REFERENCES `discovery_submissions` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `discovery_priority` (
  `submission_id` INT UNSIGNED NOT NULL,
  `phase1_outcome_1` TEXT DEFAULT NULL,
  `phase1_outcome_2` TEXT DEFAULT NULL,
  `phase2_can_wait` TEXT DEFAULT NULL,
  `budget_ballpark` VARCHAR(255) DEFAULT NULL,
  `hard_deadline` VARCHAR(255) DEFAULT NULL,
  `decision_maker` VARCHAR(255) DEFAULT NULL,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`submission_id`),
  CONSTRAINT `fk_priority_submission`
    FOREIGN KEY (`submission_id`) REFERENCES `discovery_submissions` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `discovery_attachments` (
  `submission_id` INT UNSIGNED NOT NULL,
  `planned_attachments` JSON DEFAULT NULL,
  `notes` TEXT DEFAULT NULL,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`submission_id`),
  CONSTRAINT `fk_attachments_submission`
    FOREIGN KEY (`submission_id`) REFERENCES `discovery_submissions` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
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
  `hub_agent` TINYINT(1) NOT NULL DEFAULT 0 COMMENT 'May act as a Report Hub agent through MCP',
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
),
(
  'cesargomez909@gmail.com', 'Cesar', 'Gomez', 'platform_owner', 'active', 'en'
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

-- end CRM foundation
-- Documents library, reminder flows, in-app notifications, MCP OAuth

CREATE TABLE IF NOT EXISTS `crm_documents` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `public_id` CHAR(36) NOT NULL,
  `title` VARCHAR(255) NOT NULL,
  `filename` VARCHAR(255) NOT NULL,
  `mime_type` VARCHAR(120) NOT NULL,
  `size_bytes` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `storage_provider` ENUM('vercel_blob','url','local') NOT NULL DEFAULT 'vercel_blob',
  `storage_key` VARCHAR(500) NOT NULL,
  `blob_url` VARCHAR(1000) DEFAULT NULL,
  `folder` VARCHAR(120) DEFAULT NULL,
  `tags_json` JSON DEFAULT NULL,
  `uploaded_by_admin_id` INT UNSIGNED DEFAULT NULL,
  `deleted_at` DATETIME DEFAULT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_crm_docs_public` (`public_id`),
  KEY `idx_crm_docs_folder` (`folder`),
  KEY `idx_crm_docs_deleted` (`deleted_at`),
  CONSTRAINT `fk_crm_docs_uploader`
    FOREIGN KEY (`uploaded_by_admin_id`) REFERENCES `admins` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `crm_document_links` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `document_id` BIGINT UNSIGNED NOT NULL,
  `entity_type` VARCHAR(64) NOT NULL,
  `entity_id` VARCHAR(64) NOT NULL,
  `link_role` VARCHAR(32) NOT NULL DEFAULT 'attachment',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_doc_link` (`document_id`, `entity_type`, `entity_id`, `link_role`),
  KEY `idx_doc_links_entity` (`entity_type`, `entity_id`),
  CONSTRAINT `fk_doc_links_doc`
    FOREIGN KEY (`document_id`) REFERENCES `crm_documents` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `reminder_flows` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `public_id` CHAR(36) NOT NULL,
  `name` VARCHAR(200) NOT NULL,
  `description` TEXT DEFAULT NULL,
  `trigger_event` VARCHAR(64) NOT NULL,
  `audience` ENUM('staff','external','both') NOT NULL DEFAULT 'staff',
  `is_active` TINYINT(1) NOT NULL DEFAULT 1,
  `created_by_admin_id` INT UNSIGNED DEFAULT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_reminder_flows_public` (`public_id`),
  KEY `idx_reminder_flows_trigger` (`trigger_event`, `is_active`),
  CONSTRAINT `fk_reminder_flows_creator`
    FOREIGN KEY (`created_by_admin_id`) REFERENCES `admins` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `reminder_flow_steps` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `flow_id` INT UNSIGNED NOT NULL,
  `step_order` INT NOT NULL DEFAULT 0,
  `step_type` ENUM('send_email','internal_alert') NOT NULL DEFAULT 'send_email',
  `delay_minutes` INT NOT NULL DEFAULT 0,
  `label` VARCHAR(200) DEFAULT NULL,
  `subject` VARCHAR(500) DEFAULT NULL,
  `body` MEDIUMTEXT DEFAULT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_rfs_flow_order` (`flow_id`, `step_order`),
  CONSTRAINT `fk_rfs_flow`
    FOREIGN KEY (`flow_id`) REFERENCES `reminder_flows` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `reminder_flow_attachments` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `public_id` CHAR(36) NOT NULL,
  `flow_id` INT UNSIGNED NOT NULL,
  `attachable_type` VARCHAR(64) NOT NULL,
  `attachable_id` VARCHAR(64) NOT NULL,
  `status` ENUM('active','paused','completed','cancelled') NOT NULL DEFAULT 'active',
  `context_json` JSON DEFAULT NULL,
  `idempotency_key` VARCHAR(190) NOT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_rfa_public` (`public_id`),
  UNIQUE KEY `uq_rfa_idem` (`idempotency_key`),
  KEY `idx_rfa_attachable` (`attachable_type`, `attachable_id`),
  CONSTRAINT `fk_rfa_flow`
    FOREIGN KEY (`flow_id`) REFERENCES `reminder_flows` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `reminder_jobs` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `attachment_id` BIGINT UNSIGNED NOT NULL,
  `step_id` INT UNSIGNED NOT NULL,
  `scheduled_for` DATETIME NOT NULL,
  `status` ENUM('pending','sent','skipped','failed') NOT NULL DEFAULT 'pending',
  `channel` ENUM('email','in_app') NOT NULL DEFAULT 'email',
  `dedupe_key` VARCHAR(190) NOT NULL,
  `attempt_count` INT UNSIGNED NOT NULL DEFAULT 0,
  `last_error` VARCHAR(500) DEFAULT NULL,
  `sent_at` DATETIME DEFAULT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_reminder_jobs_dedupe` (`dedupe_key`),
  KEY `idx_reminder_jobs_due` (`status`, `scheduled_for`),
  CONSTRAINT `fk_rj_attachment`
    FOREIGN KEY (`attachment_id`) REFERENCES `reminder_flow_attachments` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_rj_step`
    FOREIGN KEY (`step_id`) REFERENCES `reminder_flow_steps` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `admin_notifications` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `admin_id` INT UNSIGNED NOT NULL,
  `kind` VARCHAR(64) NOT NULL,
  `title` VARCHAR(255) NOT NULL,
  `body` TEXT DEFAULT NULL,
  `href` VARCHAR(500) DEFAULT NULL,
  `entity_type` VARCHAR(64) DEFAULT NULL,
  `entity_id` VARCHAR(64) DEFAULT NULL,
  `read_at` DATETIME DEFAULT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_admin_notif_inbox` (`admin_id`, `read_at`, `id`),
  CONSTRAINT `fk_admin_notif_admin`
    FOREIGN KEY (`admin_id`) REFERENCES `admins` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `mcp_oauth_clients` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `client_id` VARCHAR(64) NOT NULL,
  `client_secret_hash` VARCHAR(255) DEFAULT NULL,
  `client_name` VARCHAR(255) DEFAULT NULL,
  `redirect_uris_json` JSON NOT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_mcp_client_id` (`client_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `mcp_oauth_codes` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `code_hash` VARCHAR(255) NOT NULL,
  `client_id` VARCHAR(64) NOT NULL,
  `admin_id` INT UNSIGNED NOT NULL,
  `redirect_uri` VARCHAR(500) NOT NULL,
  `code_challenge` VARCHAR(255) DEFAULT NULL,
  `code_challenge_method` VARCHAR(16) DEFAULT NULL,
  `expires_at` DATETIME NOT NULL,
  `consumed_at` DATETIME DEFAULT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_mcp_code_hash` (`code_hash`),
  KEY `idx_mcp_codes_admin` (`admin_id`),
  CONSTRAINT `fk_mcp_codes_admin`
    FOREIGN KEY (`admin_id`) REFERENCES `admins` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `mcp_oauth_tokens` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `token_hash` VARCHAR(255) NOT NULL,
  `refresh_token_hash` VARCHAR(255) DEFAULT NULL,
  `client_id` VARCHAR(64) NOT NULL,
  `admin_id` INT UNSIGNED NOT NULL,
  `scopes` VARCHAR(255) DEFAULT NULL,
  `expires_at` DATETIME NOT NULL,
  `revoked_at` DATETIME DEFAULT NULL,
  `last_used_at` DATETIME DEFAULT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_mcp_token_hash` (`token_hash`),
  KEY `idx_mcp_tokens_admin` (`admin_id`),
  CONSTRAINT `fk_mcp_tokens_admin`
    FOREIGN KEY (`admin_id`) REFERENCES `admins` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `mcp_audit_logs` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `admin_id` INT UNSIGNED DEFAULT NULL,
  `tool_name` VARCHAR(120) NOT NULL,
  `confirm` TINYINT(1) NOT NULL DEFAULT 0,
  `request_json` JSON DEFAULT NULL,
  `result_json` JSON DEFAULT NULL,
  `error_message` VARCHAR(500) DEFAULT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_mcp_audit_admin` (`admin_id`, `id`),
  CONSTRAINT `fk_mcp_audit_admin`
    FOREIGN KEY (`admin_id`) REFERENCES `admins` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Seed default reminder flows for tasks
INSERT INTO `reminder_flows` (`public_id`, `name`, `description`, `trigger_event`, `audience`, `is_active`)
SELECT UUID(), 'Task assigned', 'Notify assignee when a task is assigned', 'task_assigned', 'staff', 1
FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM `reminder_flows` WHERE `trigger_event` = 'task_assigned' AND `name` = 'Task assigned');

INSERT INTO `reminder_flows` (`public_id`, `name`, `description`, `trigger_event`, `audience`, `is_active`)
SELECT UUID(), 'Task due soon', 'Alert 24h before due date', 'task_due_soon', 'staff', 1
FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM `reminder_flows` WHERE `trigger_event` = 'task_due_soon');

INSERT INTO `reminder_flows` (`public_id`, `name`, `description`, `trigger_event`, `audience`, `is_active`)
SELECT UUID(), 'Task overdue', 'Alert when task is past due', 'task_overdue', 'staff', 1
FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM `reminder_flows` WHERE `trigger_event` = 'task_overdue');

INSERT INTO `reminder_flow_steps` (`flow_id`, `step_order`, `step_type`, `delay_minutes`, `label`, `subject`, `body`)
SELECT f.id, 0, 'internal_alert', 0, 'In-app', 'Task assigned: {{task_key}}', '{{title}} was assigned to you.'
FROM `reminder_flows` f
WHERE f.trigger_event = 'task_assigned'
  AND NOT EXISTS (SELECT 1 FROM `reminder_flow_steps` s WHERE s.flow_id = f.id);

INSERT INTO `reminder_flow_steps` (`flow_id`, `step_order`, `step_type`, `delay_minutes`, `label`, `subject`, `body`)
SELECT f.id, 1, 'send_email', 0, 'Email', 'Assigned: {{task_key}} {{title}}', 'Hi {{assignee_first_name}},\n\nYou were assigned {{task_key}}: {{title}}.\nDue: {{due_at}}\n\nOpen: {{task_url}}'
FROM `reminder_flows` f
WHERE f.trigger_event = 'task_assigned'
  AND (SELECT COUNT(*) FROM `reminder_flow_steps` s WHERE s.flow_id = f.id) < 2;

INSERT INTO `reminder_flow_steps` (`flow_id`, `step_order`, `step_type`, `delay_minutes`, `label`, `subject`, `body`)
SELECT f.id, 0, 'internal_alert', 0, 'In-app', 'Due soon: {{task_key}}', '{{title}} is due within 24 hours.'
FROM `reminder_flows` f
WHERE f.trigger_event = 'task_due_soon'
  AND NOT EXISTS (SELECT 1 FROM `reminder_flow_steps` s WHERE s.flow_id = f.id);

INSERT INTO `reminder_flow_steps` (`flow_id`, `step_order`, `step_type`, `delay_minutes`, `label`, `subject`, `body`)
SELECT f.id, 0, 'internal_alert', 0, 'In-app', 'Overdue: {{task_key}}', '{{title}} is past due.'
FROM `reminder_flows` f
WHERE f.trigger_event = 'task_overdue'
  AND NOT EXISTS (SELECT 1 FROM `reminder_flow_steps` s WHERE s.flow_id = f.id);

-- ---------------------------------------------------------------------------
-- Contacts address book + Conversations hub (WhatsApp via 360dialog)
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS `contacts` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `public_id` CHAR(36) NOT NULL,
  `first_name` VARCHAR(100) NOT NULL,
  `last_name` VARCHAR(100) NOT NULL,
  `email` VARCHAR(255) DEFAULT NULL,
  `phone` VARCHAR(32) DEFAULT NULL COMMENT 'E.164 preferred',
  `company` VARCHAR(255) DEFAULT NULL,
  `preferred_language` ENUM('en','es') NOT NULL DEFAULT 'en',
  `admin_notes` TEXT DEFAULT NULL,
  `assigned_admin_id` INT UNSIGNED DEFAULT NULL,
  `created_by_admin_id` INT UNSIGNED DEFAULT NULL,
  `deleted_at` DATETIME DEFAULT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_contacts_public_id` (`public_id`),
  KEY `idx_contacts_email` (`email`),
  KEY `idx_contacts_phone` (`phone`),
  KEY `idx_contacts_deleted` (`deleted_at`),
  KEY `idx_contacts_assigned` (`assigned_admin_id`),
  CONSTRAINT `fk_contacts_assigned_admin`
    FOREIGN KEY (`assigned_admin_id`) REFERENCES `admins`(`id`) ON DELETE SET NULL,
  CONSTRAINT `fk_contacts_created_by`
    FOREIGN KEY (`created_by_admin_id`) REFERENCES `admins`(`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `conversation_unknown_contacts` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `phone_e164` VARCHAR(32) DEFAULT NULL,
  `email` VARCHAR(255) DEFAULT NULL,
  `display_name` VARCHAR(200) DEFAULT NULL,
  `wa_id` VARCHAR(32) DEFAULT NULL COMMENT 'WhatsApp wa_id digits',
  `status` ENUM('open','linked','dismissed') NOT NULL DEFAULT 'open',
  `linked_contact_id` INT UNSIGNED DEFAULT NULL,
  `last_message_at` DATETIME DEFAULT NULL,
  `last_message_preview` VARCHAR(500) DEFAULT NULL,
  `unread_count` INT UNSIGNED NOT NULL DEFAULT 0,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_unknown_phone` (`phone_e164`),
  KEY `idx_unknown_wa` (`wa_id`),
  KEY `idx_unknown_status` (`status`),
  KEY `idx_unknown_linked` (`linked_contact_id`),
  CONSTRAINT `fk_unknown_linked_contact`
    FOREIGN KEY (`linked_contact_id`) REFERENCES `contacts`(`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `conversations` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `channel` ENUM('whatsapp','internal') NOT NULL DEFAULT 'whatsapp',
  `last_message_at` DATETIME DEFAULT NULL,
  `last_message_preview` VARCHAR(500) DEFAULT NULL,
  `unread_count` INT UNSIGNED NOT NULL DEFAULT 0,
  `assigned_admin_id` INT UNSIGNED DEFAULT NULL,
  `unknown_contact_id` INT UNSIGNED DEFAULT NULL,
  `contact_id` INT UNSIGNED DEFAULT NULL,
  `status` ENUM('open','snoozed','closed','archived') NOT NULL DEFAULT 'open',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_conversations_assigned` (`assigned_admin_id`),
  KEY `idx_conversations_status` (`status`),
  KEY `idx_conversations_channel` (`channel`),
  KEY `idx_conversations_unknown` (`unknown_contact_id`),
  KEY `idx_conversations_contact` (`contact_id`),
  KEY `idx_conversations_last_msg` (`last_message_at`),
  CONSTRAINT `fk_conversations_admin`
    FOREIGN KEY (`assigned_admin_id`) REFERENCES `admins`(`id`) ON DELETE SET NULL,
  CONSTRAINT `fk_conversations_unknown`
    FOREIGN KEY (`unknown_contact_id`) REFERENCES `conversation_unknown_contacts`(`id`) ON DELETE SET NULL,
  CONSTRAINT `fk_conversations_contact`
    FOREIGN KEY (`contact_id`) REFERENCES `contacts`(`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `conversation_messages` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `conversation_id` INT UNSIGNED NOT NULL,
  `direction` ENUM('inbound','outbound','internal','system') NOT NULL,
  `channel` ENUM('whatsapp','internal') NOT NULL DEFAULT 'whatsapp',
  `body` MEDIUMTEXT DEFAULT NULL,
  `media_url` VARCHAR(1000) DEFAULT NULL,
  `media_content_type` VARCHAR(120) DEFAULT NULL,
  `media_filename` VARCHAR(255) DEFAULT NULL,
  `from_address` VARCHAR(255) DEFAULT NULL,
  `to_address` VARCHAR(255) DEFAULT NULL,
  `provider_message_id` VARCHAR(255) DEFAULT NULL,
  `provider_status` VARCHAR(50) DEFAULT NULL,
  `template_name` VARCHAR(120) DEFAULT NULL COMMENT 'WhatsApp HSM template name when used',
  `sent_by_admin_id` INT UNSIGNED DEFAULT NULL,
  `error_message` TEXT DEFAULT NULL,
  `metadata_json` JSON DEFAULT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_messages_conversation` (`conversation_id`),
  KEY `idx_messages_created` (`created_at`),
  UNIQUE KEY `uk_messages_channel_provider` (`channel`, `provider_message_id`),
  CONSTRAINT `fk_messages_conversation`
    FOREIGN KEY (`conversation_id`) REFERENCES `conversations`(`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_messages_admin`
    FOREIGN KEY (`sent_by_admin_id`) REFERENCES `admins`(`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `conversation_templates` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `name` VARCHAR(150) NOT NULL,
  `channel` ENUM('whatsapp','internal') NOT NULL DEFAULT 'whatsapp',
  `kind` ENUM('session','hsm') NOT NULL DEFAULT 'session'
    COMMENT 'session = free-text snippet; hsm = Meta approved template name',
  `subject` VARCHAR(255) DEFAULT NULL,
  `body` MEDIUMTEXT NOT NULL,
  `hsm_name` VARCHAR(120) DEFAULT NULL,
  `hsm_language` VARCHAR(16) DEFAULT NULL COMMENT 'e.g. en_US',
  `variables_json` JSON DEFAULT NULL,
  `is_active` TINYINT(1) NOT NULL DEFAULT 1,
  `sort_order` INT NOT NULL DEFAULT 0,
  `created_by_admin_id` INT UNSIGNED DEFAULT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_conv_tmpl_channel_active` (`channel`, `is_active`),
  KEY `idx_conv_tmpl_sort` (`sort_order`, `id`),
  CONSTRAINT `fk_conv_tmpl_admin`
    FOREIGN KEY (`created_by_admin_id`) REFERENCES `admins`(`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------------
-- Report Hub (migration 20261215_120000_report_hub.sql)
-- ---------------------------------------------------------------------------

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
  `parent_job_id` INT UNSIGNED DEFAULT NULL,
  `reused` TINYINT(1) NOT NULL DEFAULT 0,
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
  KEY `idx_hub_jobs_parent` (`parent_job_id`),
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
  `last_seen_at` DATETIME DEFAULT NULL,
  `sessions_json` JSON DEFAULT NULL,
  `current_job_id` INT UNSIGNED DEFAULT NULL,
  `app_version` VARCHAR(40) DEFAULT NULL,
  `watcher_seen_at` DATETIME DEFAULT NULL,
  `watcher_version` VARCHAR(40) DEFAULT NULL,
  PRIMARY KEY (`agent_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Mac watcher tokens (gmza_…): poll-only; SHA-256 stored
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

-- ============================================================
-- SOCIAL (Meta) — see migrations/20261222_120000_social_meta.sql
-- ============================================================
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
