-- Update Cesar Gomez platform-owner login email (OTP login at /admin/login).
-- Idempotent; skipped if the new email already belongs to another admin (UNIQUE email).

UPDATE `admins` AS a
LEFT JOIN `admins` AS existing ON existing.`email` = 'cesargomez909@gmail.com'
SET a.`email` = 'cesargomez909@gmail.com'
WHERE a.`email` = 'cesar@go-mez.com'
  AND existing.`id` IS NULL;
