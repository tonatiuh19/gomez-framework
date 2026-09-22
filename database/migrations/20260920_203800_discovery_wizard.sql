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
