import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import type { VersionPolicy } from "./version";
import type { RollbackMode, SmokeCheck } from "./helpers";

export type RequiredProdEnv = {
  name: string;
  why: string;
  fix: string;
};

export type DeployConfig = {
  /** When set, read/write app_version scoped to this tenant_id. */
  settingsTenantId: number | null;
  versionDescription: string;
  versionPolicy: VersionPolicy;
  injectBuildEnvVersion: boolean;
  preferValidateAll: boolean;
  cleanupFixturesScript: string;
  requiredTables: string[];
  requiredProdEnv: RequiredProdEnv[];
  healthUrl: string;
  healthAttempts: number;
  healthDelayMs: number;
  stampRetries: number;
  requireCleanTree: boolean;
  requireVercelAuth: boolean;
  /** Branch deploys must run from ("" disables the check). */
  releaseBranch: string;
  /** Fail when local branch is behind origin; offer push when ahead. */
  requireSyncedWithRemote: boolean;
  /** Run `npm run build` locally before deploying. */
  localBuild: boolean;
  /** Checks run with `vercel curl` against the new deployment. */
  smokeChecks: SmokeCheck[];
  smokeAttempts: number;
  /** ask = prompt in a terminal, automatic when unattended. */
  rollbackOnFailure: RollbackMode;
  /** Retries for `vercel --prod` when no deployment was created. */
  vercelRetries: number;
  /** Hold a MySQL GET_LOCK so two deploys cannot overlap. */
  deployLock: boolean;
  /** Create and push git tag v<version> after success. */
  gitTag: boolean;
  /** Table listing applied migration filenames ("" disables; skipped when the table is missing). */
  migrationsTable: string;
  migrationsDir: string;
  /** Print "What's new" after success (Claude writes it when ANTHROPIC_API_KEY is set; Slack when configured). */
  releaseNotes: boolean;
};

export const defaultDeployConfig: DeployConfig = {
  settingsTenantId: null,
  versionDescription:
    "Current deployed application version shown in the admin settings page.",
  versionPolicy: "any",
  injectBuildEnvVersion: true,
  preferValidateAll: true,
  cleanupFixturesScript: "test:cleanup-fixtures",
  requiredTables: ["system_settings"],
  requiredProdEnv: [],
  healthUrl: "",
  healthAttempts: 6,
  healthDelayMs: 5_000,
  stampRetries: 4,
  requireCleanTree: true,
  requireVercelAuth: true,
  releaseBranch: "main",
  requireSyncedWithRemote: true,
  localBuild: true,
  smokeChecks: [
    { path: "/api/health", json: { status: "ok" } },
    { path: "/", contains: ['<div id="root"'] },
  ],
  smokeAttempts: 3,
  rollbackOnFailure: "ask",
  vercelRetries: 2,
  deployLock: true,
  gitTag: true,
  migrationsTable: "schema_migrations",
  migrationsDir: "database/migrations",
  releaseNotes: true,
};

const CONFIG_CANDIDATES = [
  "deploy.config.ts",
  "deploy.config.mjs",
  "deploy.config.js",
  "gomez.deploy.config.ts",
  "scripts/deploy.config.ts",
];

/**
 * Load project overrides from the consumer repo (cwd).
 * Missing file → package defaults only.
 */
export async function loadProjectConfig(
  cwd = process.cwd(),
): Promise<Partial<DeployConfig>> {
  for (const rel of CONFIG_CANDIDATES) {
    const full = path.resolve(cwd, rel);
    if (!fs.existsSync(full)) continue;
    const mod = (await import(pathToFileURL(full).href)) as {
      default?: Partial<DeployConfig>;
    };
    return mod.default ?? {};
  }
  return {};
}

export async function resolveDeployConfig(
  cwd = process.cwd(),
): Promise<DeployConfig> {
  const project = await loadProjectConfig(cwd);
  const tenantEnv = process.env.DEPLOY_SETTINGS_TENANT_ID?.trim();
  const healthEnv = process.env.PROD_HEALTH_URL?.trim();
  const siteUrl = process.env.VITE_PUBLIC_SITE_URL?.trim();

  const merged: DeployConfig = {
    ...defaultDeployConfig,
    ...project,
    requiredProdEnv: project.requiredProdEnv ?? defaultDeployConfig.requiredProdEnv,
    requiredTables: project.requiredTables ?? defaultDeployConfig.requiredTables,
    smokeChecks: project.smokeChecks ?? defaultDeployConfig.smokeChecks,
  };

  if (tenantEnv && /^\d+$/.test(tenantEnv)) {
    merged.settingsTenantId = Number(tenantEnv);
  }

  if (healthEnv) {
    merged.healthUrl = healthEnv;
  } else if (!merged.healthUrl && siteUrl) {
    merged.healthUrl = `${siteUrl.replace(/\/$/, "")}/api/health`;
  }

  return merged;
}
