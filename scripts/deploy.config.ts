/**
 * App-level deploy knobs for this repo.
 * Engine: `@tonatiuh19/gomez-deploy` (do not fork the CLI in product apps).
 */
import type { DeployConfig } from "@tonatiuh19/gomez-deploy";

const config: Partial<DeployConfig> = {
  settingsTenantId: null,
  versionDescription:
    "Current deployed application version shown in the admin settings page.",
  versionPolicy: "any",
  injectBuildEnvVersion: true,
  preferValidateAll: true,
  cleanupFixturesScript: "",
  requiredTables: ["system_settings", "hub_jobs", "hub_reports", "hub_outbox"],
  requiredProdEnv: [
    {
      name: "JWT_SECRET",
      why: "auth / session tokens",
      fix: "Add JWT_SECRET to Vercel → Project → Settings → Environment Variables (Production)",
    },
    {
      name: "DB_HOST",
      why: "TiDB / MySQL connectivity",
      fix: "Sync DB_* from .env into Vercel Production",
    },
    {
      name: "DB_USER",
      why: "TiDB / MySQL connectivity",
      fix: "Sync DB_* from .env into Vercel Production",
    },
    {
      name: "DB_PASSWORD",
      why: "TiDB / MySQL connectivity",
      fix: "Sync DB_* from .env into Vercel Production",
    },
    {
      name: "DB_NAME",
      why: "TiDB / MySQL connectivity",
      fix: "Sync DB_* from .env into Vercel Production",
    },
    {
      name: "DB_PORT",
      why: "TiDB / MySQL connectivity",
      fix: "Sync DB_* from .env into Vercel Production",
    },
    {
      name: "HUB_KEYS_JSON",
      why: "Report Hub encryption of stored reports",
      fix: "Add {\"k1\":\"<openssl rand -base64 32>\"} to Vercel Production",
    },
    {
      name: "HUB_ACTIVE_KEY_ID",
      why: "Report Hub active encryption key",
      fix: "Add HUB_ACTIVE_KEY_ID=k1 to Vercel Production",
    },
  ],
  healthAttempts: 6,
  healthDelayMs: 5_000,
  stampRetries: 4,
  requireCleanTree: true,
  requireVercelAuth: true,
  releaseBranch: "main",
  localBuild: true,
  rollbackOnFailure: "ask",
  deployLock: true,
  gitTag: true,
};

export default config;
