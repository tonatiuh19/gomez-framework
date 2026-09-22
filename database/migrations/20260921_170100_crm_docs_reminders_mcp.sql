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
