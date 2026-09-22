-- Seed Cesar Gomez as platform owner (OTP login at /admin/login)

INSERT INTO `admins` (
  `email`, `first_name`, `last_name`, `role`, `status`, `preferred_language`
) VALUES (
  'cesar@go-mez.com', 'Cesar', 'Gomez', 'platform_owner', 'active', 'en'
)
ON DUPLICATE KEY UPDATE
  `first_name` = VALUES(`first_name`),
  `last_name` = VALUES(`last_name`),
  `role` = VALUES(`role`),
  `status` = VALUES(`status`);
