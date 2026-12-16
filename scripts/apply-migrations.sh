#!/usr/bin/env bash
# Apply pending database migrations to TiDB Cloud (reads credentials from .env).
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

if [[ ! -f .env ]]; then
  echo "❌ .env not found at $ROOT/.env"
  exit 1
fi

DB_PASS=$(grep "^DB_PASSWORD" .env | cut -d'=' -f2-)
DB_HOST=$(grep "^DB_HOST" .env | cut -d'=' -f2-)
DB_PORT=$(grep "^DB_PORT" .env | cut -d'=' -f2-)
DB_USER=$(grep "^DB_USER" .env | cut -d'=' -f2-)
DB_NAME=$(grep "^DB_NAME" .env | cut -d'=' -f2-)

MYSQL=(mysql -h "$DB_HOST" -P "$DB_PORT" -u "$DB_USER" -p"$DB_PASS" "$DB_NAME"
  --ssl-mode=REQUIRED --protocol=TCP)

run_migration() {
  local file="$1"
  echo ""
  echo "▶ Applying $(basename "$file") ..."
  if "${MYSQL[@]}" < "$file" 2>&1; then
    echo "✅ $(basename "$file")"
  else
    echo "❌ $(basename "$file") failed — aborting to avoid schema drift."
    exit 1
  fi
}

echo "🔍 Checking current schema ..."
"${MYSQL[@]}" -e "
  SELECT COUNT(*) AS has_system_settings
  FROM information_schema.TABLES
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'system_settings';
"

run_migration "database/migrations/20260920_191600_system_settings_app_version.sql"
run_migration "database/migrations/20260920_203800_discovery_wizard.sql"
run_migration "database/migrations/20260921_164700_crm_auth_team_tasks.sql"
run_migration "database/migrations/20260921_170100_crm_docs_reminders_mcp.sql"
run_migration "database/migrations/20260921_185400_seed_cesar_platform_owner.sql"
run_migration "database/migrations/20261007_170000_contacts_conversations_whatsapp.sql"
run_migration "database/migrations/20261215_120000_report_hub.sql"
run_migration "database/migrations/20261216_120000_hub_queue_v2.sql"

echo ""
echo "🔍 Verifying system_settings + discovery + CRM + Conversations ..."
"${MYSQL[@]}" -e "
  DESCRIBE system_settings;
  SELECT setting_key, setting_value FROM system_settings WHERE setting_key = 'app_version';
  SHOW TABLES LIKE 'discovery_%';
  SHOW TABLES LIKE 'contacts';
  SHOW TABLES LIKE 'conversations';
  SHOW TABLES LIKE 'conversation_%';
  SELECT id, email, role, status FROM admins;
  SELECT slug, is_default FROM crm_workflows;
  SELECT COUNT(*) AS statuses FROM crm_workflow_statuses;
"

echo ""
echo "🎉 Done."
