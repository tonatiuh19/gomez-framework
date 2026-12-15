/**
 * @tonatiuh19/gomez-deploy — production deploy CLI (Vercel)
 *
 * Install in product apps; keep only deploy.config.ts in the app repo.
 * Deploys TO Vercel via `vercel --prod`. Package installs for Vercel builds
 * use GitHub Packages (see packages/README.md) — Vercel is not an npm registry.
 */
import "dotenv/config";

import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { createInterface } from "node:readline/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import mysql from "mysql2/promise";
import { resolveDeployConfig, type DeployConfig } from "./config";
import { checkApiIndexInline } from "./check-api-inline";
import {
  checkDeployVersion,
  type VersionPolicy,
} from "./version";
import { bannerLines, c, resultBanner } from "./banner";
import {
  decideRollback,
  evaluateSmoke,
  extractDeploymentUrl,
  formatDuration,
  looksLikeSecretFile,
  npmrcHasLiteralToken,
  porcelainPaths,
  shouldRetryVercel,
  suggestCommitMessage,
  versionChoices,
} from "./helpers";

/** Set once in runDeployCli: false when --yes or no TTY (unattended). */
let interactive = false;

async function ask(question: string): Promise<string> {
  if (!interactive) return "";
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  try {
    return (await rl.question(question)).trim();
  } finally {
    rl.close();
  }
}

async function confirm(question: string): Promise<boolean> {
  return (await ask(`${question} (y/N): `)).toLowerCase() === "y";
}

const timings: Array<{ name: string; ms: number; ok: boolean }> = [];

async function stage<T>(name: string, fn: () => Promise<T>): Promise<T> {
  console.log(`\n${c.cyan("▶")} ${c.bold(name)}`);
  const started = Date.now();
  try {
    const out = await fn();
    timings.push({ name, ms: Date.now() - started, ok: true });
    return out;
  } catch (err) {
    timings.push({ name, ms: Date.now() - started, ok: false });
    throw err;
  }
}

function printTimings() {
  if (!timings.length) return;
  console.log(c.bold("\n⏱  Stage timings"));
  for (const t of timings) {
    console.log(
      `  ${t.ok ? c.green("✔") : c.red("✖")} ${t.name.padEnd(34)} ${c.dim(formatDuration(t.ms))}`,
    );
  }
}

function requireEnv(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

function normalizeVersion(value: string): string {
  return value.trim();
}

function dbConfig() {
  return {
    host: requireEnv("DB_HOST"),
    port: Number(requireEnv("DB_PORT")),
    user: requireEnv("DB_USER"),
    password: requireEnv("DB_PASSWORD"),
    database: requireEnv("DB_NAME"),
    ssl:
      process.env.DB_SSL === "false"
        ? undefined
        : { minVersion: "TLSv1.2" as const },
    enableKeepAlive: true,
    connectTimeout: 20_000,
  };
}

async function withDb<T>(fn: (conn: mysql.Connection) => Promise<T>): Promise<T> {
  const conn = await mysql.createConnection(dbConfig());
  try {
    return await fn(conn);
  } finally {
    await conn.end().catch(() => undefined);
  }
}

let testsRunning = false;
let interrupted = false;

function packageScripts(): Record<string, string> {
  try {
    const raw = fs.readFileSync(
      path.resolve(process.cwd(), "package.json"),
      "utf8",
    );
    const pkg = JSON.parse(raw) as { scripts?: Record<string, string> };
    return pkg.scripts ?? {};
  } catch {
    return {};
  }
}

function hasNpmScript(name: string): boolean {
  return Boolean(name && packageScripts()[name]);
}

function installInterruptCleanup(cleanupScript: string) {
  if (!cleanupScript || !hasNpmScript(cleanupScript)) return;

  const onSignal = (signal: NodeJS.Signals) => {
    if (interrupted) process.exit(130);
    interrupted = true;
    if (!testsRunning) process.exit(130);
    console.log(
      `\n⛔ ${signal}: stopping tests and cleaning up test data (Ctrl+C again to skip)...\n`,
    );
    setTimeout(() => {
      const r = spawnSync("npm", ["run", cleanupScript], {
        stdio: "inherit",
        env: process.env,
      });
      console.log(
        r.status === 0
          ? "\n✅ Test data cleaned up. Deploy aborted.\n"
          : `\n⚠️ Cleanup failed. Run: npm run ${cleanupScript}\n`,
      );
      process.exit(130);
    }, 1500);
  };
  process.on("SIGINT", onSignal);
  process.on("SIGTERM", onSignal);
}

async function runCommand(
  command: string,
  args: string[],
  env: NodeJS.ProcessEnv = process.env,
) {
  await new Promise<void>((resolve, reject) => {
    const child = spawn(command, args, {
      stdio: "inherit",
      shell: false,
      env,
    });

    child.on("error", reject);
    child.on("exit", (code) => {
      if (code === 0) {
        resolve();
        return;
      }
      reject(
        new Error(
          `${command} ${args.join(" ")} failed with exit code ${code ?? "unknown"}`,
        ),
      );
    });
  });
}

async function captureCommand(command: string, args: string[]): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      stdio: ["ignore", "pipe", "pipe"],
      shell: false,
      env: process.env,
    });
    let out = "";
    child.stdout.on("data", (d) => (out += String(d)));
    child.stderr.on("data", (d) => (out += String(d)));
    child.on("error", reject);
    child.on("exit", (code) =>
      code === 0
        ? resolve(out)
        : reject(
            new Error(
              `${command} ${args.join(" ")} failed with exit code ${code ?? "unknown"}`,
            ),
          ),
    );
  });
}

async function assertCleanWorkingTree() {
  const status = (await captureCommand("git", ["status", "--porcelain"])).trim();
  if (status) {
    throw new Error(
      `Working tree has ${status.split("\n").length} uncommitted change(s). Commit first or pass --allow-dirty.`,
    );
  }
}

async function assertVercelAuthenticated() {
  try {
    await captureCommand("npx", ["vercel", "whoami"]);
  } catch {
    throw new Error("Vercel CLI is not logged in. Run: npx vercel login");
  }
}

async function assertRequiredTables(tables: string[]) {
  if (!tables.length) return;
  const missing = await withDb(async (conn) => {
    const [rows] = await conn.query<mysql.RowDataPacket[]>(
      `SELECT table_name AS name FROM information_schema.tables
        WHERE table_schema = DATABASE() AND table_name IN (?)`,
      [tables],
    );
    const found = new Set(
      (rows as mysql.RowDataPacket[]).map((r) => String(r.name)),
    );
    return tables.filter((t) => !found.has(t));
  });
  if (missing.length) {
    throw new Error(
      `Apply migrations first; missing tables: ${missing.join(", ")}`,
    );
  }
}

async function runApiInlineCheck() {
  const inline = checkApiIndexInline();
  console.log(inline.report);
  if (!inline.ok) {
    throw new Error(
      "api/index.ts has relative runtime imports — inline the logic before deploying to Vercel.",
    );
  }
}

async function runPreDeployChecks(config: DeployConfig) {
  console.log("\n🧪 Pre-deploy checks...\n");
  await runApiInlineCheck();

  const scripts = packageScripts();
  const useValidateAll =
    config.preferValidateAll && Boolean(scripts["validate:all"]);

  if (useValidateAll) {
    testsRunning = true;
    try {
      await runCommand("npm", ["run", "validate:all"]);
    } finally {
      testsRunning = false;
    }
    console.log("\n✅ validate:all passed.\n");
  } else {
    if (scripts.typecheck) {
      await runCommand("npm", ["run", "typecheck"]);
      console.log("\n✅ Typecheck passed.\n");
    }
    if (scripts.test) {
      const cleanup = config.cleanupFixturesScript;
      const shouldCleanup = Boolean(cleanup && hasNpmScript(cleanup));
      testsRunning = true;
      try {
        await runCommand("npm", ["test"]);
        console.log("\n✅ Full test suite passed.\n");
      } finally {
        testsRunning = false;
        if (shouldCleanup && !interrupted) {
          console.log("🧹 Purging leftover test data from the shared DB...\n");
          await runCommand("npm", ["run", cleanup]);
          console.log("\n✅ Fixture cleanup done.\n");
        }
      }
    }
  }

  if (config.localBuild && scripts.build) {
    await runCommand("npm", ["run", "build"]);
    console.log("\n✅ Local production build passed.\n");
  }
}

async function checkProductionEnv(config: DeployConfig) {
  if (!config.requiredProdEnv.length) return;

  console.log("\n🔐 Checking Vercel production env vars...\n");
  let listing: string;
  try {
    listing = await captureCommand("npx", ["vercel", "env", "ls", "production"]);
  } catch (err) {
    console.log(
      `⚠️  Could not list Vercel env vars (${(err as Error).message}). Skipping env check.`,
    );
    return;
  }

  const names = new Set(
    listing
      .split("\n")
      .map((line) => line.trim().split(/\s+/)[0])
      .filter((n): n is string => Boolean(n && /^[A-Z][A-Z0-9_]*$/.test(n))),
  );
  const missing = config.requiredProdEnv.filter((v) => !names.has(v.name));
  if (!missing.length) {
    console.log("✅ Required production env vars present.\n");
    return;
  }

  for (const v of missing) {
    console.log(
      `❌ Missing ${v.name} in Vercel Production — needed for ${v.why}.\n   Fix: ${v.fix}`,
    );
  }

  if (
    !(await confirm(
      "\n❓ Deploy anyway? Those features may fail until the var is added.",
    ))
  ) {
    throw new Error("Deploy cancelled: missing production env vars.");
  }
}

async function verifyProductionHealth(config: DeployConfig) {
  const url = config.healthUrl?.trim();
  if (!url) {
    console.log("ℹ️  No healthUrl configured — skipping post-deploy health check.");
    return;
  }

  let lastError = "no response";
  for (let attempt = 1; attempt <= config.healthAttempts; attempt++) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(15_000) });
      if (res.ok) {
        console.log(`✅ Health check passed: ${url}`);
        return;
      }
      lastError = `HTTP ${res.status}`;
    } catch (error) {
      lastError = error instanceof Error ? error.message : String(error);
    }
    if (attempt < config.healthAttempts) {
      await new Promise((r) => setTimeout(r, config.healthDelayMs));
    }
  }
  throw new Error(
    `${url} is failing (${lastError}).`,
  );
}

async function promptForVersion(
  currentVersion: string | null,
  policy: VersionPolicy,
): Promise<string> {
  const choices = versionChoices(currentVersion);
  console.log(`\n🏷️  Current production version: ${currentVersion?.trim() || "not set"}`);

  if (!interactive) {
    if (!choices.length) {
      throw new Error(
        "Unattended deploy needs an explicit version (current version is not semver).",
      );
    }
    console.log(`   Unattended: using next patch ${choices[0]!.version}`);
    return choices[0]!.version;
  }

  choices.forEach((ch, i) =>
    console.log(`   ${i + 1}) ${ch.label.padEnd(6)} ${ch.version}`),
  );
  console.log(`   ${choices.length + 1}) custom`);

  while (true) {
    const raw = await ask(
      choices.length ? `✏️  Choose [1]: ` : "✏️  Enter deploy version: ",
    );
    let candidate = raw;
    const n = Number(raw || "1");
    if (choices.length && Number.isInteger(n) && n >= 1 && n <= choices.length) {
      candidate = choices[n - 1]!.version;
    } else if (choices.length && n === choices.length + 1) {
      candidate = await ask("✏️  Enter deploy version: ");
    }
    const check = checkDeployVersion(candidate, currentVersion, policy);
    if (check.ok === false) {
      console.log(c.red(`❌ ${check.reason}`));
      continue;
    }
    if (await confirm(`❓ Deploy version ${check.version} to production?`)) {
      return check.version;
    }
    console.log("❌ Not confirmed. Choose again or Ctrl+C to abort.");
  }
}

async function readAppVersion(config: DeployConfig): Promise<string | null> {
  return withDb(async (conn) => {
    if (config.settingsTenantId != null) {
      const [rows] = await conn.query<mysql.RowDataPacket[]>(
        `SELECT setting_value
           FROM system_settings
          WHERE setting_key = 'app_version'
            AND (tenant_id = ? OR tenant_id IS NULL)
          ORDER BY tenant_id DESC
          LIMIT 1`,
        [config.settingsTenantId],
      );
      return (rows as mysql.RowDataPacket[])[0]?.setting_value ?? null;
    }

    const [rows] = await conn.query<mysql.RowDataPacket[]>(
      `SELECT setting_value
         FROM system_settings
        WHERE setting_key = 'app_version'
        LIMIT 1`,
    );
    return (rows as mysql.RowDataPacket[])[0]?.setting_value ?? null;
  });
}

async function writeAppVersion(
  deployVersion: string,
  config: DeployConfig,
): Promise<void> {
  await withDb(async (conn) => {
    if (config.settingsTenantId != null) {
      await conn.execute(
        `INSERT INTO system_settings (
           tenant_id,
           setting_key,
           setting_value,
           setting_type,
           description,
           updated_at
         ) VALUES (?, 'app_version', ?, 'string', ?, NOW())
         ON DUPLICATE KEY UPDATE
           setting_value = VALUES(setting_value),
           setting_type = VALUES(setting_type),
           description = VALUES(description),
           updated_at = NOW()`,
        [config.settingsTenantId, deployVersion, config.versionDescription],
      );
      return;
    }

    await conn.execute(
      `INSERT INTO system_settings (
         setting_key,
         setting_value,
         description,
         updated_at
       ) VALUES ('app_version', ?, ?, NOW())
       ON DUPLICATE KEY UPDATE
         setting_value = VALUES(setting_value),
         description = VALUES(description),
         updated_at = NOW()`,
      [deployVersion, config.versionDescription],
    );
  });
}

async function stampAppVersionWithRetry(
  deployVersion: string,
  config: DeployConfig,
): Promise<boolean> {
  const max = Math.max(1, config.stampRetries);
  for (let attempt = 1; attempt <= max; attempt++) {
    try {
      await writeAppVersion(deployVersion, config);
      return true;
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      if (attempt === max) {
        console.warn(
          `\n⚠️  Deploy is LIVE, but saving app_version ${deployVersion} failed (${msg}).\n   Run: npm run deploy:stamp-version -- ${deployVersion}`,
        );
        return false;
      }
      console.warn(
        `⏳ Saving app_version failed (${msg}); retrying (${attempt}/${max - 1})...`,
      );
      await new Promise((r) => setTimeout(r, attempt * 5_000));
    }
  }
  return false;
}

type ParsedCli = {
  stampOnly: boolean;
  skipChecks: boolean;
  allowDirty: boolean;
  dryRun: boolean;
  yes: boolean;
  explicitVersion: string;
  vercelArgs: string[];
};

export function parseCli(argv: string[]): ParsedCli {
  const stampOnly = argv[0] === "--stamp-only";
  const flags = new Set([
    "--skip-checks",
    "--skip-tests",
    "--allow-dirty",
    "--dry-run",
    "--stamp-only",
    "--yes",
    "-y",
  ]);
  const filtered = argv.filter((arg) => !flags.has(arg));
  const explicitVersion = filtered.find((arg) => !arg.startsWith("-")) ?? "";
  const vercelArgs = explicitVersion
    ? filtered.filter(
        (arg, index) => index !== filtered.indexOf(explicitVersion),
      )
    : filtered;

  return {
    stampOnly,
    skipChecks:
      argv.includes("--skip-checks") ||
      argv.includes("--skip-tests") ||
      process.env.SKIP_DEPLOY_CHECKS === "1" ||
      process.env.SKIP_DEPLOY_CHECKS === "true",
    allowDirty: argv.includes("--allow-dirty"),
    dryRun: argv.includes("--dry-run"),
    yes: argv.includes("--yes") || argv.includes("-y"),
    explicitVersion,
    vercelArgs,
  };
}

async function git(args: string[]): Promise<string> {
  return (await captureCommand("git", args)).trim();
}

async function gitGates(config: DeployConfig, cli: ParsedCli): Promise<void> {
  const branch = await git(["rev-parse", "--abbrev-ref", "HEAD"]);
  if (config.releaseBranch && branch !== config.releaseBranch) {
    throw new Error(
      `Deploys run from "${config.releaseBranch}" (current: "${branch}").`,
    );
  }

  const tracked = (await git(["ls-files"])).split("\n").filter(Boolean);
  const dirty = porcelainPaths(await captureCommand("git", ["status", "--porcelain"]));
  const isSecret = (f: string) =>
    looksLikeSecretFile(f) ||
    (/(^|\/)\.npmrc$/.test(f) &&
      fs.existsSync(f) &&
      npmrcHasLiteralToken(fs.readFileSync(f, "utf8")));
  const secrets = [...new Set([...tracked, ...dirty])].filter(isSecret);
  const trackedSecrets = secrets.filter((f) => tracked.includes(f));
  if (trackedSecrets.length) {
    throw new Error(
      `Secret-looking files are tracked by git: ${trackedSecrets.join(", ")}. Remove them from git first.`,
    );
  }

  if (dirty.length && config.requireCleanTree && !cli.allowDirty) {
    console.log(c.yellow(`⚠️  ${dirty.length} uncommitted change(s).`));
    const safe = dirty.filter((f) => !isSecret(f));
    if (safe.length !== dirty.length) {
      console.log(
        c.yellow("   Secret-looking files are dirty and will NOT be committed: ") +
          dirty.filter(isSecret).join(", "),
      );
    }
    if (!safe.length || !(await confirm("❓ Commit and push these changes now?"))) {
      throw new Error(
        "Working tree is not clean. Commit first or pass --allow-dirty.",
      );
    }
    const suggestion = suggestCommitMessage(
      (await captureCommand("git", ["status", "--porcelain"]))
        .split("\n")
        .filter((l) => l.trim() && safe.includes(porcelainPaths(l)[0]!))
        .join("\n"),
    );
    console.log(`   Suggested: ${c.cyan(suggestion)}`);
    const message = (await ask("✏️  Commit message (Enter = suggested): ")) || suggestion;
    if (!message) throw new Error("Empty commit message — aborted.");
    await runCommand("git", ["add", "--", ...safe]);
    await runCommand("git", ["commit", "-m", message]);
  }

  if (config.requireSyncedWithRemote) {
    try {
      await git(["fetch", "--quiet", "origin", branch]);
    } catch {
      console.log(c.yellow("⚠️  git fetch failed — cannot verify remote sync."));
      return;
    }
    const counts = await git(["rev-list", "--left-right", "--count", `origin/${branch}...HEAD`]);
    const [behind, ahead] = counts.split(/\s+/).map(Number);
    if (behind) {
      throw new Error(`Branch is ${behind} commit(s) behind origin/${branch}. Pull first.`);
    }
    if (ahead) {
      if (!(await confirm(`❓ ${ahead} commit(s) not pushed. Push to origin/${branch} now?`))) {
        throw new Error("Unpushed commits — push before deploying.");
      }
      await runCommand("git", ["push", "origin", branch]);
    }
  }
}

function vercelScope(): string[] {
  try {
    const raw = fs.readFileSync(path.resolve(process.cwd(), ".vercel/project.json"), "utf8");
    const orgId = (JSON.parse(raw) as { orgId?: string }).orgId;
    return orgId ? ["--scope", orgId] : [];
  } catch {
    return [];
  }
}

async function teeCommand(
  command: string,
  args: string[],
  env: NodeJS.ProcessEnv,
): Promise<{ code: number; output: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: ["inherit", "pipe", "pipe"], env });
    let output = "";
    child.stdout.on("data", (d) => {
      output += String(d);
      process.stdout.write(d);
    });
    child.stderr.on("data", (d) => {
      output += String(d);
      process.stderr.write(d);
    });
    child.on("error", reject);
    child.on("exit", (code) => resolve({ code: code ?? 1, output }));
  });
}

async function vercelDeploy(
  config: DeployConfig,
  args: string[],
  env: NodeJS.ProcessEnv,
): Promise<string> {
  const max = Math.max(1, config.vercelRetries + 1);
  for (let attempt = 1; ; attempt++) {
    const { code, output } = await teeCommand("npx", args, env);
    const url = extractDeploymentUrl(output);
    if (code === 0 && url) return url;
    if (code === 0) throw new Error("vercel finished but printed no deployment URL.");
    if (url) {
      console.log(c.yellow(`\n🔎 Deployment ${url} was created but failed; inspecting...`));
      await runCommand("npx", ["vercel", "inspect", url, ...vercelScope()]).catch(() => undefined);
      throw new Error(`Vercel deployment failed (${url}).`);
    }
    if (!shouldRetryVercel(output, attempt, max)) {
      throw new Error(`vercel --prod failed with exit code ${code}.`);
    }
    console.log(c.yellow(`⏳ Network problem talking to Vercel; retrying (${attempt}/${max - 1})...`));
    await new Promise((r) => setTimeout(r, attempt * 5_000));
  }
}

async function smokeTest(config: DeployConfig, deploymentUrl: string): Promise<string | null> {
  for (const check of config.smokeChecks) {
    let reason = "no response";
    let passed = false;
    for (let attempt = 1; attempt <= Math.max(1, config.smokeAttempts); attempt++) {
      try {
        const body = await captureCommand("npx", [
          "vercel", "curl", check.path, "--deployment", deploymentUrl, "--yes", ...vercelScope(),
          "--", "--silent", "--show-error", "--max-time", "20",
        ]);
        const r = evaluateSmoke(check, body);
        if (r.ok) {
          passed = true;
          break;
        }
        reason = r.reason ?? "unexpected body";
      } catch (err) {
        reason = err instanceof Error ? err.message : String(err);
      }
      if (attempt < config.smokeAttempts) await new Promise((r) => setTimeout(r, 5_000));
    }
    console.log(`  ${passed ? c.green("✔") : c.red("✖")} ${check.path}${passed ? "" : c.dim(`  (${reason})`)}`);
    if (!passed) return `${check.path}: ${reason}`;
  }
  return null;
}

async function rollback(config: DeployConfig, why: string): Promise<boolean> {
  const decision = decideRollback(config.rollbackOnFailure, interactive);
  if (decision === "skip") return false;
  if (decision === "prompt" && !(await confirm(`❓ ${why}. Roll production back to the previous deployment?`))) {
    return false;
  }
  console.log(c.yellow("\n⏪ Rolling back production..."));
  await runCommand("npx", ["vercel", "rollback", "--yes", "--timeout", "3m", ...vercelScope()]);
  console.log(c.green("✅ Rollback complete."));
  return true;
}

async function acquireDeployLock(): Promise<(() => Promise<void>) | null> {
  const conn = await mysql.createConnection(dbConfig());
  try {
    const [rows] = await conn.query<mysql.RowDataPacket[]>(
      "SELECT GET_LOCK('gomez_deploy', 0) AS got",
    );
    if (Number((rows as mysql.RowDataPacket[])[0]?.got) !== 1) {
      await conn.end().catch(() => undefined);
      throw new Error("Another deploy is running (deploy lock held).");
    }
  } catch (err) {
    if ((err as Error).message.startsWith("Another deploy")) throw err;
    await conn.end().catch(() => undefined);
    console.log(c.yellow(`⚠️  Deploy lock unavailable (${(err as Error).message}); continuing without it.`));
    return null;
  }
  return async () => {
    await conn.query("SELECT RELEASE_LOCK('gomez_deploy')").catch(() => undefined);
    await conn.end().catch(() => undefined);
  };
}

async function projectInfo(): Promise<Record<string, string>> {
  let name = path.basename(process.cwd());
  try {
    name = (JSON.parse(fs.readFileSync("package.json", "utf8")) as { name?: string }).name || name;
  } catch {
    /* keep folder name */
  }
  const branch = await git(["rev-parse", "--abbrev-ref", "HEAD"]).catch(() => "?");
  const commit = await git(["log", "-1", "--format=%h %s"]).catch(() => "?");
  return {
    project: name,
    branch,
    commit: commit.length > 60 ? `${commit.slice(0, 57)}...` : commit,
    mode: interactive ? "interactive" : "unattended",
    started: new Date().toLocaleString(),
  };
}

async function runOptionalPostDeployHook(version: string): Promise<void> {
  const candidates = [
    path.resolve(process.cwd(), "deploy.hooks.ts"),
    path.resolve(process.cwd(), "scripts/deploy.hooks.ts"),
  ];
  const hooksPath = candidates.find((p) => fs.existsSync(p));
  if (!hooksPath) return;

  try {
    const mod = (await import(pathToFileURL(hooksPath).href)) as {
      afterSuccessfulDeploy?: (v: string) => Promise<void> | void;
    };
    if (typeof mod.afterSuccessfulDeploy !== "function") return;
    await mod.afterSuccessfulDeploy(version);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.warn(`⚠️  Post-deploy hook skipped: ${msg}`);
  }
}

export async function runDeployCli(argv = process.argv.slice(2)): Promise<void> {
  const config = await resolveDeployConfig();
  const cli = parseCli(argv);
  interactive = Boolean(process.stdin.isTTY && process.stdout.isTTY && !cli.yes);

  if (cli.stampOnly) {
    const v = normalizeVersion(cli.explicitVersion || argv[1] || "");
    if (!v) {
      throw new Error("Usage: gomez-deploy --stamp-only <version>");
    }
    dbConfig();
    const check = checkDeployVersion(v, await readAppVersion(config), config.versionPolicy);
    if (check.ok === false) throw new Error(check.reason);
    await writeAppVersion(check.version, config);
    console.log(`✅ app_version set to ${check.version}.`);
    return;
  }

  for (const line of bannerLines(await projectInfo())) console.log(line);

  installInterruptCleanup(config.cleanupFixturesScript);
  dbConfig();

  let releaseLock: (() => Promise<void>) | null = null;
  try {
    if (config.deployLock && !cli.dryRun) {
      releaseLock = await stage("Deploy lock", acquireDeployLock);
    }
    await stage("Git gates", () => gitGates(config, cli));
    if (config.requireVercelAuth) {
      await stage("Vercel login", assertVercelAuthenticated);
    }
    await stage("Database tables", () => assertRequiredTables(config.requiredTables));

    if (!cli.skipChecks) {
      await stage("api-inline · typecheck · full tests · build", () =>
        runPreDeployChecks(config),
      );
      if (config.requireCleanTree && !cli.allowDirty) {
        await stage("Git re-check after tests", assertCleanWorkingTree);
      }
    } else {
      console.log(c.yellow("\n⚠️  Skipping pre-deploy checks (--skip-checks / SKIP_DEPLOY_CHECKS).\n"));
    }
    // Env check always runs — it is cheap and catches broken prod config.
    await stage("Production env vars", () => checkProductionEnv(config));

    if (cli.dryRun) {
      console.log(resultBanner(true, "Dry run passed. Nothing was deployed."));
      return;
    }

    const currentVersion = await readAppVersion(config);
    const deployVersionRaw = cli.explicitVersion
      ? normalizeVersion(cli.explicitVersion)
      : await promptForVersion(currentVersion, config.versionPolicy);
    const versionCheck = checkDeployVersion(deployVersionRaw, currentVersion, config.versionPolicy);
    if (versionCheck.ok === false) throw new Error(versionCheck.reason);
    const deployVersion = versionCheck.version;

    const buildEnv = config.injectBuildEnvVersion
      ? { ...process.env, VITE_APP_VERSION: deployVersion, APP_VERSION: deployVersion }
      : process.env;
    const vercelArgs = [
      "vercel",
      "--prod",
      "--yes",
      ...vercelScope(),
      ...(config.injectBuildEnvVersion
        ? ["--build-env", `VITE_APP_VERSION=${deployVersion}`, "--build-env", `APP_VERSION=${deployVersion}`]
        : []),
      ...cli.vercelArgs,
    ];

    const deploymentUrl = await stage(`Vercel production deploy ${deployVersion}`, () =>
      vercelDeploy(config, vercelArgs, buildEnv),
    );

    const smokeFailure = await stage("Smoke tests (vercel curl)", async () => {
      const failure = await smokeTest(config, deploymentUrl);
      if (failure) return failure;
      if (config.healthUrl) {
        try {
          await verifyProductionHealth(config);
        } catch (err) {
          return (err as Error).message;
        }
      }
      return null;
    });

    if (smokeFailure) {
      const rolled = await rollback(config, `Smoke test failed (${smokeFailure})`).catch((err) => {
        console.log(c.red(`❌ Rollback failed: ${(err as Error).message}. Run: npx vercel rollback`));
        return false;
      });
      throw new Error(
        `Smoke test failed (${smokeFailure}). ${rolled ? "Production was rolled back." : "Production was NOT rolled back — run: npx vercel rollback"} app_version unchanged.`,
      );
    }

    const stamped = await stage("Stamp app_version", () =>
      stampAppVersionWithRetry(deployVersion, config),
    );

    if (config.gitTag) {
      await stage(`Git tag v${deployVersion}`, async () => {
        try {
          await runCommand("git", ["tag", "-a", `v${deployVersion}`, "-m", `Release ${deployVersion}`]);
          await runCommand("git", ["push", "origin", `v${deployVersion}`]);
        } catch (err) {
          console.log(c.yellow(`⚠️  Tag skipped: ${(err as Error).message}`));
        }
      });
    }

    await runOptionalPostDeployHook(deployVersion);
    printTimings();
    console.log(
      resultBanner(
        true,
        `v${deployVersion} is live → ${deploymentUrl}${stamped ? "" : " (app_version NOT stamped)"}`,
      ),
    );
  } catch (err) {
    printTimings();
    throw err;
  } finally {
    if (releaseLock) await releaseLock();
  }
}

const isDirectRun =
  process.argv[1] &&
  (path.resolve(process.argv[1]) === fileURLToPath(import.meta.url) ||
    process.argv[1].endsWith(`${path.sep}cli.ts`) ||
    process.argv[1].includes("gomez-deploy"));

if (isDirectRun) {
  runDeployCli()
    .then(() => process.exit(0))
    .catch((error) => {
      console.error(
        resultBanner(false, error instanceof Error ? error.message : String(error)),
      );
      process.exit(1);
    });
}
