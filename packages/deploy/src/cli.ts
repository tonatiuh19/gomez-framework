/**
 * @tonatiuh19/gomez-deploy — production deploy CLI (Vercel), Disrupting Labs edition.
 *
 * Everything groundwork / starkeeper / quicksanta deploy scripts do, in one engine:
 * banner · deploy lock · git menu (commit+push / wait for me / abort) · secrets guard ·
 * api-inline · migrations · typecheck · full tests with live dashboard · build · git re-check ·
 * prod env check · version menu · vercel --prod (retry + follow with inspect) · smoke test
 * (vercel curl) · rollback · stamp · tag · "What's new" · Telegram questions/alerts (optional) ·
 * test-data purge on any abort · stage timings.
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
import { checkDeployVersion, type VersionPolicy } from "./version";
import { bannerLines, c, resultBanner } from "./banner";
import { ask, isUnattended, notify, projectName, setUnattended, type Choice } from "./ask";
import {
  collectRelease,
  postReleaseNotesToSlack,
  writeReleaseNotes,
} from "./releaseNotes";
import {
  NETWORK_ERROR,
  evaluateSmoke,
  extractDeploymentUrl,
  formatDuration,
  looksLikeSecretFile,
  npmrcHasLiteralToken,
  parseVercelInspectStatus,
  pendingMigrations,
  porcelainPaths,
  suggestCommitMessage,
  versionChoices,
} from "./helpers";

// ── state ─────────────────────────────────────────────────────────────────────
/** Where the deploy is, for the abort message ("aborted during tests"). */
let stage = "starting";
let testsRunning = false;
let testsStarted = false;
let purged = true;
let interrupted = false;
let cleanupScript = "";
const timings: Array<{ name: string; ms: number; ok: boolean }> = [];

// ── env / db ──────────────────────────────────────────────────────────────────
function requireEnv(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`Missing required environment variable: ${name}`);
  return value;
}

function dbConfig() {
  return {
    host: requireEnv("DB_HOST"),
    port: Number(requireEnv("DB_PORT")),
    user: requireEnv("DB_USER"),
    password: requireEnv("DB_PASSWORD"),
    database: requireEnv("DB_NAME"),
    ssl: process.env.DB_SSL === "false" ? undefined : { minVersion: "TLSv1.2" as const },
    // TiDB Serverless drops idle sockets; never hold a conn across vercel --prod.
    enableKeepAlive: true,
    connectTimeout: 20_000,
  };
}

/** Short-lived connection with retries (TiDB blips must not abort a deploy). */
async function withDb<T>(fn: (conn: mysql.Connection) => Promise<T>, attempts = 3): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    let conn: mysql.Connection | null = null;
    try {
      conn = await mysql.createConnection(dbConfig());
      return await fn(conn);
    } catch (err) {
      const code = (err as { code?: string }).code || "";
      const transient = /ECONNRESET|ETIMEDOUT|PROTOCOL_CONNECTION_LOST|EPIPE|ENOTFOUND|EAI_AGAIN/.test(code);
      if (!transient || attempt >= attempts) throw err;
      console.log(c.yellow(`⏳ Database connection dropped (${code}); retrying (${attempt}/${attempts - 1})...`));
      await new Promise((r) => setTimeout(r, attempt * 3_000));
    } finally {
      await conn?.end().catch(() => undefined);
    }
  }
}

// ── processes ─────────────────────────────────────────────────────────────────
function packageScripts(): Record<string, string> {
  try {
    const pkg = JSON.parse(fs.readFileSync(path.resolve(process.cwd(), "package.json"), "utf8")) as {
      scripts?: Record<string, string>;
    };
    return pkg.scripts ?? {};
  } catch {
    return {};
  }
}

const hasNpmScript = (name: string) => Boolean(name && packageScripts()[name]);

async function runCommand(command: string, args: string[], env: NodeJS.ProcessEnv = process.env) {
  await new Promise<void>((resolve, reject) => {
    const child = spawn(command, args, { stdio: "inherit", shell: false, env });
    child.on("error", reject);
    child.on("exit", (code) =>
      code === 0
        ? resolve()
        : reject(new Error(`${command} ${args.join(" ")} failed with exit code ${code ?? "unknown"}`)),
    );
  });
}

async function captureCommand(command: string, args: string[]): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: ["ignore", "pipe", "pipe"], shell: false, env: process.env });
    let out = "";
    child.stdout.on("data", (d) => (out += String(d)));
    child.stderr.on("data", (d) => (out += String(d)));
    child.on("error", reject);
    child.on("exit", (code) =>
      code === 0
        ? resolve(out)
        : reject(new Error(`${command} ${args.join(" ")} failed with exit code ${code ?? "unknown"}`)),
    );
  });
}

/** stdout only — for commands whose stdout is data (vercel prints banners on stderr). */
async function captureStdout(command: string, args: string[]): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: ["ignore", "pipe", "pipe"], env: process.env });
    let out = "";
    let err = "";
    child.stdout.on("data", (d) => (out += String(d)));
    child.stderr.on("data", (d) => (err += String(d)));
    child.on("error", reject);
    child.on("exit", (code) =>
      code === 0 ? resolve(out) : reject(new Error(err.trim().split("\n").pop() || `${command} exit ${code}`)),
    );
  });
}

const git = (args: string[]) => captureCommand("git", args).then((o) => o.trim());

// ── stages / timings ──────────────────────────────────────────────────────────
async function step<T>(name: string, fn: () => Promise<T>): Promise<T> {
  stage = name;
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
  const total = timings.reduce((s, t) => s + t.ms, 0);
  console.log(c.bold("\n⏱  Stage timings"));
  for (const t of timings) {
    console.log(`  ${t.ok ? c.green("✔") : c.red("✖")} ${t.name.padEnd(34)} ${c.dim(formatDuration(t.ms))}`);
  }
  console.log(`  ${"".padEnd(36)}${c.bold(formatDuration(total))} ${c.dim("total")}`);
}

// ── test data cleanup + abort alerts ─────────────────────────────────────────
function purgeTestData(reason: string) {
  if (!cleanupScript || !hasNpmScript(cleanupScript)) {
    purged = true;
    return;
  }
  console.log(`\n🧹 ${reason}: purging test data from the shared DB...\n`);
  const r = spawnSync("npm", ["run", cleanupScript], { stdio: "inherit", env: process.env });
  purged = r.status === 0;
  console.log(purged ? "\n✅ Test data cleaned up.\n" : `\n⚠️ Cleanup failed. Run: npm run ${cleanupScript}\n`);
}

const FAILURES_FILE = () => path.resolve(process.cwd(), "node_modules/.cache/dl-test-failures.json");

function failedTests(): string[] {
  try {
    return JSON.parse(fs.readFileSync(FAILURES_FILE(), "utf8")) as string[];
  } catch {
    return [];
  }
}

const tgSafe = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** Telegram (when linked): why, where, failed tests, cleanup. Never throws; at most ~10s. */
async function notifyAbort(reason: string): Promise<void> {
  const list = /test/i.test(stage) ? failedTests() : [];
  const tests = list.length
    ? `\n${list.slice(0, 5).map((t) => `• ${t}`).join("\n")}${list.length > 5 ? `\n… and ${list.length - 5} more` : ""}`
    : "";
  const cleanup = testsStarted
    ? purged
      ? "\n🧹 Test data cleaned up."
      : `\n⚠️ Test data cleanup did not finish: run npm run ${cleanupScript}`
    : "";
  const text = `❌ <b>${tgSafe(projectName)} deploy aborted</b> (during ${tgSafe(stage)})\n${tgSafe(reason).slice(0, 600)}${tgSafe(tests)}${cleanup}`;
  await Promise.race([notify(text), new Promise((r) => setTimeout(r, 10_000))]);
}

function installInterruptCleanup() {
  const onSignal = (signal: NodeJS.Signals) => {
    if (interrupted) process.exit(130);
    interrupted = true;
    console.log(c.red(`\n⛔ ${signal}: deploy aborted (Ctrl+C again to skip the cleanup).`));
    // Wait for vitest workers to exit, then purge so staff never see test rows.
    setTimeout(() => {
      if (testsStarted && !purged) purgeTestData("Aborted");
      printTimings();
      void notifyAbort(`Stopped by hand (${signal === "SIGINT" ? "Ctrl+C" : signal}).`).finally(() => process.exit(130));
    }, testsRunning ? 1500 : 0);
  };
  process.on("SIGINT", onSignal);
  process.on("SIGTERM", onSignal);
}

// ── git ───────────────────────────────────────────────────────────────────────
function secretCheck(files: string[]): string[] {
  return files.filter(
    (f) =>
      looksLikeSecretFile(f) ||
      (/(^|\/)\.npmrc$/.test(f) && fs.existsSync(f) && npmrcHasLiteralToken(fs.readFileSync(f, "utf8"))),
  );
}

type GitState = { branch: string; files: string[]; porcelain: string; ahead: number; behind: number };

async function gitState(config: DeployConfig): Promise<GitState> {
  const branch = await git(["rev-parse", "--abbrev-ref", "HEAD"]);
  if (config.releaseBranch && branch !== config.releaseBranch) {
    throw new Error(`Deploys run from ${config.releaseBranch} only (you are on "${branch}"). Merge first.`);
  }
  const tracked = (await git(["ls-files"])).split("\n").filter(Boolean);
  const porcelain = await captureCommand("git", ["status", "--porcelain"]);
  const files = porcelainPaths(porcelain);
  const secrets = secretCheck([...new Set([...tracked, ...files])]);
  if (secrets.length) {
    throw new Error(`These look like secrets and must never be committed or uploaded: ${secrets.join(", ")}. Add them to .gitignore first.`);
  }
  let ahead = 0;
  let behind = 0;
  if (config.requireSyncedWithRemote) {
    await runCommand("git", ["fetch", "--quiet", "origin", branch]);
    behind = Number(await git(["rev-list", "--count", `HEAD..origin/${branch}`])) || 0;
    ahead = Number(await git(["rev-list", "--count", `origin/${branch}..HEAD`])) || 0;
  }
  return { branch, files, porcelain, ahead, behind };
}

/** Deploys only ship what is on origin/<branch>: commit + push (suggested or own message), wait, or abort. */
async function resolveGit(config: DeployConfig, allowDirty: boolean): Promise<void> {
  while (true) {
    const s = await gitState(config);
    if (s.behind > 0) {
      throw new Error(`${s.branch} is ${s.behind} commit(s) behind origin/${s.branch}. Pull first (git pull --rebase), then deploy.`);
    }
    const dirty = s.files.length > 0 && config.requireCleanTree && !allowDirty;
    if (!dirty && !s.ahead) {
      if (s.files.length) console.log(c.yellow(`⚠️  --allow-dirty: ${s.files.length} uncommitted change(s) will ship without being committed.`));
      console.log(c.green(`✅ ${s.branch} is clean and matches origin.`));
      return;
    }
    const suggested = dirty ? suggestCommitMessage(s.porcelain) : "";
    const what = dirty
      ? `${s.files.length} uncommitted change(s)${s.ahead ? ` and ${s.ahead} unpushed commit(s)` : ""} on ${s.branch}`
      : `${s.ahead} commit(s) on ${s.branch} not pushed to origin`;
    if (dirty) {
      console.log(c.yellow(`\n📝 ${what}:`));
      for (const f of s.files.slice(0, 12)) console.log(c.dim(`   ${f}`));
      if (s.files.length > 12) console.log(c.dim(`   … and ${s.files.length - 12} more`));
    }
    const choices: Choice[] = [
      ...(dirty
        ? [
            { key: "suggested", label: `Commit + push: "${suggested}"` },
            { key: "custom", label: "Commit + push with my own message", text: "Commit message:" },
          ]
        : [{ key: "push", label: `Push ${s.ahead} commit(s) to origin/${s.branch}`, auto: true }]),
      { key: "manual", label: "I'll handle it in another terminal (wait for me)" },
      { key: "abort", label: "Abort the deploy" },
    ];
    const a = await ask(`${what}. Deploys only ship what is on origin/${s.branch}.`, choices);
    if (a.key === "abort") throw new Error("Deploy cancelled.");
    if (a.key === "manual") {
      await waitForCleanBranch(config);
      continue;
    }
    if (dirty) {
      const message = a.key === "custom" && a.text ? a.text : suggested;
      await runCommand("git", ["add", "-A"]);
      await runCommand("git", ["commit", "--quiet", "-m", message]);
      console.log(c.green(`✅ Committed: ${message}`));
    }
    await runCommand("git", ["push", "origin", s.branch]);
    console.log(c.green(`✅ Pushed to origin/${s.branch}.`));
  }
}

/** "I'll handle it": re-check every 5s until clean and pushed (Enter re-checks now). */
async function waitForCleanBranch(config: DeployConfig): Promise<void> {
  console.log("\n⏳ Waiting for you: commit and push in another terminal tab. Enter re-checks now, Ctrl+C aborts.");
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const enter = () => rl.question("").then(() => undefined);
  try {
    let pending = enter();
    while (true) {
      const s = await gitState(config).catch(() => null);
      if (s && !s.files.length && !s.ahead && !s.behind) {
        console.log(c.green("✅ Clean and pushed. Continuing..."));
        return;
      }
      const tick = await Promise.race([pending.then(() => "enter"), new Promise((r) => setTimeout(() => r("tick"), 5000))]);
      if (tick === "enter") pending = enter();
    }
  } finally {
    rl.close();
  }
}

/** After the tests: nothing committed, pulled or edited meanwhile slips into the upload. */
async function assertGitReady(config: DeployConfig, allowDirty: boolean): Promise<void> {
  const s = await gitState(config);
  if (s.files.length && config.requireCleanTree && !allowDirty) {
    throw new Error(`${s.files.length} file(s) changed during the checks: ${s.files.slice(0, 5).join(", ")}. Commit them and deploy again.`);
  }
  if (s.behind) throw new Error(`origin/${s.branch} moved during the checks (${s.behind} new commit(s)). Pull and deploy again.`);
  if (s.ahead) throw new Error(`${s.ahead} unpushed commit(s) appeared during the checks. Push and deploy again.`);
  console.log(c.green("✅ Nothing changed during the checks."));
}

async function tagRelease(version: string): Promise<void> {
  const tag = `v${version.replace(/^v/i, "")}`;
  try {
    if (await git(["tag", "--list", tag])) {
      console.log(`ℹ️  Tag ${tag} already exists; not moving it.`);
      return;
    }
    await runCommand("git", ["tag", "-a", tag, "-m", `Production release ${version}`]);
    await runCommand("git", ["push", "--quiet", "origin", tag]);
    console.log(c.green(`✅ Tagged and pushed ${tag}.`));
  } catch (e) {
    console.warn(
      c.yellow(`⚠️  Deploy is live, but tagging failed (${(e as Error).message}). Run: git tag -a ${tag} -m "Production release ${version}" && git push origin ${tag}`),
    );
  }
}

// ── checks ────────────────────────────────────────────────────────────────────
async function assertVercelAuthenticated() {
  try {
    const who = (await captureStdout("npx", ["vercel", "whoami"])).trim();
    console.log(c.green(`✅ Vercel: ${who}`));
  } catch {
    throw new Error("Vercel CLI is not logged in. Run: npx vercel login");
  }
}

async function assertRequiredTables(tables: string[]) {
  if (!tables.length) return;
  const missing = await withDb(async (conn) => {
    const [rows] = await conn.query<mysql.RowDataPacket[]>(
      `SELECT table_name AS name FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name IN (?)`,
      [tables],
    );
    const found = new Set((rows as mysql.RowDataPacket[]).map((r) => String(r.name)));
    return tables.filter((t) => !found.has(t));
  });
  if (missing.length) throw new Error(`Apply migrations first; missing tables: ${missing.join(", ")}`);
  console.log(c.green(`✅ ${tables.length} required table(s) present.`));
}

async function checkMigrationsApplied(config: DeployConfig) {
  const dir = path.resolve(process.cwd(), config.migrationsDir);
  if (!config.migrationsTable || !fs.existsSync(dir)) return;
  const files = fs.readdirSync(dir);
  const applied = await withDb(async (conn) => {
    const [exists] = await conn.query<mysql.RowDataPacket[]>(
      `SELECT 1 FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name = ?`,
      [config.migrationsTable],
    );
    if (!(exists as mysql.RowDataPacket[]).length) return null;
    const [rows] = await conn.query<mysql.RowDataPacket[]>(`SELECT filename FROM \`${config.migrationsTable}\``);
    return new Set((rows as mysql.RowDataPacket[]).map((r) => String(r.filename)));
  });
  if (!applied) {
    console.log(c.dim(`ℹ️  No ${config.migrationsTable} table — migration tracking skipped (required tables still checked).`));
    return;
  }
  const pending = pendingMigrations(files, applied);
  if (pending.length) {
    throw new Error(`Pending database migrations (production code needs them):\n  ${pending.join("\n  ")}\nApply them, then deploy again.`);
  }
  console.log(c.green(`✅ Database migrations up to date (${files.filter((f) => f.endsWith(".sql")).length}).`));
}

const DASHBOARD = fileURLToPath(new URL("./vitestDashboard.ts", import.meta.url));

/** Full suite. On a terminal with a vitest test script: the Disrupting Labs live dashboard. */
async function runTests(testScript: string) {
  const useDashboard = process.stdout.isTTY && /^vitest\b/.test(testScript.trim()) && fs.existsSync(DASHBOARD);
  testsRunning = true;
  testsStarted = true;
  purged = false;
  try {
    if (useDashboard) await runCommand("npx", ["vitest", "--run", `--reporter=${DASHBOARD}`]);
    else await runCommand("npm", ["test"]);
    console.log(c.green("\n✅ Full test suite passed.\n"));
  } catch (err) {
    if (interrupted) throw err;
    const failed = failedTests();
    throw new Error(
      failed.length
        ? `Tests failed (${failed.length}):\n${failed.slice(0, 8).map((t) => `   • ${t}`).join("\n")}${failed.length > 8 ? `\n   … and ${failed.length - 8} more` : ""}`
        : `Tests failed (${(err as Error).message}).`,
    );
  } finally {
    testsRunning = false;
    if (!interrupted) purgeTestData("Tests finished");
  }
  if (!purged) throw new Error(`Test data cleanup failed, so staff could see test rows. Run npm run ${cleanupScript}, then deploy again.`);
}

async function checkProductionEnv(config: DeployConfig) {
  if (!config.requiredProdEnv.length) return;
  let listing: string;
  try {
    listing = await captureCommand("npx", ["vercel", "env", "ls", "production", ...vercelScope()]);
  } catch (err) {
    console.log(c.yellow(`⚠️  Could not list Vercel env vars (${(err as Error).message}). Skipping env check.`));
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
    console.log(c.green(`✅ ${config.requiredProdEnv.length} required production env vars present.`));
    return;
  }
  for (const v of missing) {
    console.log(c.red(`❌ Missing ${v.name} in Vercel Production — needed for ${v.why}.`) + `\n   Fix: ${v.fix}`);
  }
  const a = await ask("Required production env vars are missing. Those features may fail until they are added.", [
    { key: "abort", label: "Abort (add the vars first)", auto: true },
    { key: "go", label: "Deploy anyway" },
  ]);
  if (a.key !== "go") throw new Error("Deploy cancelled: missing production env vars.");
}

// ── version ───────────────────────────────────────────────────────────────────
async function readAppVersion(config: DeployConfig): Promise<string | null> {
  return withDb(async (conn) => {
    const [rows] =
      config.settingsTenantId != null
        ? await conn.query<mysql.RowDataPacket[]>(
            `SELECT setting_value FROM system_settings WHERE setting_key = 'app_version' AND (tenant_id = ? OR tenant_id IS NULL) ORDER BY tenant_id DESC LIMIT 1`,
            [config.settingsTenantId],
          )
        : await conn.query<mysql.RowDataPacket[]>(`SELECT setting_value FROM system_settings WHERE setting_key = 'app_version' LIMIT 1`);
    return (rows as mysql.RowDataPacket[])[0]?.setting_value ?? null;
  });
}

async function writeAppVersion(deployVersion: string, config: DeployConfig): Promise<void> {
  await withDb(async (conn) => {
    if (config.settingsTenantId != null) {
      await conn.execute(
        `INSERT INTO system_settings (tenant_id, setting_key, setting_value, setting_type, description, updated_at)
         VALUES (?, 'app_version', ?, 'string', ?, NOW())
         ON DUPLICATE KEY UPDATE setting_value = VALUES(setting_value), setting_type = VALUES(setting_type),
           description = VALUES(description), updated_at = NOW()`,
        [config.settingsTenantId, deployVersion, config.versionDescription],
      );
      return;
    }
    await conn.execute(
      `INSERT INTO system_settings (setting_key, setting_value, description, updated_at)
       VALUES ('app_version', ?, ?, NOW())
       ON DUPLICATE KEY UPDATE setting_value = VALUES(setting_value), description = VALUES(description), updated_at = NOW()`,
      [deployVersion, config.versionDescription],
    );
  });
}

async function stampAppVersionWithRetry(deployVersion: string, config: DeployConfig): Promise<boolean> {
  const max = Math.max(1, config.stampRetries);
  for (let attempt = 1; attempt <= max; attempt++) {
    try {
      await writeAppVersion(deployVersion, config);
      console.log(c.green(`✅ app_version = ${deployVersion}`));
      return true;
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      if (attempt === max) {
        console.warn(c.yellow(`\n⚠️  Deploy is LIVE, but saving app_version ${deployVersion} failed (${msg}).\n   Run: npm run deploy:stamp-version -- ${deployVersion}`));
        return false;
      }
      console.warn(`⏳ Saving app_version failed (${msg}); retrying (${attempt}/${max - 1})...`);
      await new Promise((r) => setTimeout(r, attempt * 5_000));
    }
  }
  return false;
}

/** Terminal-typed version, validated by the policy, confirmed. */
async function typeVersion(current: string | null, policy: VersionPolicy): Promise<string> {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  try {
    while (true) {
      const check = checkDeployVersion(await rl.question("✏️  Enter deploy version: "), current, policy);
      if (check.ok === false) {
        console.log(c.red(`❌ ${check.reason}`));
        continue;
      }
      const ok = await rl.question(`❓ Deploy version ${check.version} to production? (y/N): `);
      if (ok.trim().toLowerCase() === "y") return check.version;
    }
  } finally {
    rl.close();
  }
}

/** Patch (suggested) / minor / major, custom, type it in the terminal, or abort. */
async function chooseVersion(current: string | null, policy: VersionPolicy): Promise<string> {
  console.log(`\n🏷️  Current production version: ${c.bold(current?.trim() || "not set")}`);
  const suggestions = versionChoices(current);
  while (true) {
    const a = await ask(`Release version (now ${current?.trim() || "not set"})`, [
      ...suggestions.map((s, i) => ({
        key: s.version,
        label: `${s.version} (${s.label}${i === 0 ? ", suggested" : ""})`,
        auto: i === 0,
      })),
      { key: "custom", label: "Custom version", text: "Version:" },
      { key: "manual", label: "I'll type it in the terminal (wait for me)" },
      { key: "abort", label: "Abort the deploy" },
    ]);
    if (a.key === "abort") throw new Error("Deploy cancelled.");
    if (a.key === "manual") return typeVersion(current, policy);
    const candidate = a.key === "custom" ? a.text || "" : a.key;
    const check = checkDeployVersion(candidate, current, policy);
    if (check.ok === false) {
      console.log(c.red(`❌ ${check.reason}`));
      continue;
    }
    return check.version;
  }
}

// ── vercel ────────────────────────────────────────────────────────────────────
function vercelScope(): string[] {
  try {
    const raw = fs.readFileSync(path.resolve(process.cwd(), ".vercel/project.json"), "utf8");
    const orgId = (JSON.parse(raw) as { orgId?: string }).orgId;
    return orgId ? ["--scope", orgId] : [];
  } catch {
    return [];
  }
}

async function vercelDeployOnce(args: string[], env: NodeJS.ProcessEnv): Promise<string> {
  let output = "";
  const code = await new Promise<number | null>((resolve, reject) => {
    // stdin ignored + --yes: the CLI must never sit waiting for an answer nobody will type.
    const child = spawn("npx", args, { stdio: ["ignore", "pipe", "pipe"], env });
    child.stdout.on("data", (d) => {
      output += String(d);
      process.stdout.write(d);
    });
    child.stderr.on("data", (d) => {
      output += String(d);
      process.stderr.write(d);
    });
    child.on("error", reject);
    child.on("exit", resolve);
  });
  const url = extractDeploymentUrl(output);
  if (code === 0 && url) return url;
  if (code === 0) throw new Error("vercel finished but printed no deployment URL.");
  if (!url || !NETWORK_ERROR.test(output)) {
    const err = new Error(url ? `Vercel deployment failed: ${url} (open it on vercel.com for the build log)` : `vercel --prod failed with exit code ${code}`) as Error & { retryable?: boolean };
    // Network drop before any deployment existed → nothing to follow, safe to retry.
    err.retryable = !url && NETWORK_ERROR.test(output);
    throw err;
  }
  // The CLI lost its connection but the deployment exists: follow it with `vercel inspect`.
  console.log(c.yellow(`\n⏳ The Vercel CLI lost its connection, but the deployment was created. Following it: ${url}`));
  const deadline = Date.now() + 25 * 60_000;
  let misses = 0;
  while (Date.now() < deadline) {
    const st = parseVercelInspectStatus(await captureCommand("npx", ["vercel", "inspect", url, ...vercelScope()]).catch(() => ""));
    if (st === "ready") {
      console.log(c.green("✅ Vercel deployment is Ready and live."));
      return url;
    }
    if (st === "error") throw new Error(`Vercel deployment failed: ${url} (open it on vercel.com for the build log)`);
    if (st === null && ++misses >= 10) throw new Error(`Couldn't read the Vercel deployment status 10 times in a row: ${url}`);
    if (st !== null) misses = 0;
    await new Promise((r) => setTimeout(r, 15_000));
  }
  throw new Error(`Vercel deployment still not Ready after 25 minutes: ${url}`);
}

async function vercelDeploy(config: DeployConfig, args: string[], env: NodeJS.ProcessEnv): Promise<string> {
  const attempts = Math.max(1, config.vercelRetries + 1);
  for (let attempt = 1; ; attempt++) {
    try {
      return await vercelDeployOnce(args, env);
    } catch (e) {
      const err = e as Error & { retryable?: boolean };
      if (!err.retryable || attempt >= attempts) throw err;
      const wait = attempt * 10;
      console.log(c.yellow(`\n🔁 The connection to Vercel dropped before the deployment was created (attempt ${attempt}/${attempts}). Retrying in ${wait}s…`));
      await new Promise((r) => setTimeout(r, wait * 1000));
    }
  }
}

/** Every smoke check via `vercel curl` (passes Deployment Protection). Returns the failure or null. */
async function smokeTest(config: DeployConfig, deploymentUrl: string): Promise<string | null> {
  for (const check of config.smokeChecks) {
    let reason = "no response";
    let passed = false;
    for (let attempt = 1; attempt <= Math.max(1, config.smokeAttempts); attempt++) {
      try {
        const body = await captureStdout("npx", [
          "vercel", "curl", check.path, "--deployment", deploymentUrl, "--yes", ...vercelScope(),
          "--", "--silent", "--show-error", "--max-time", "20",
        ]);
        const r = evaluateSmoke(check, body);
        if (r.ok) {
          passed = true;
          break;
        }
        reason = `${r.reason ?? "unexpected body"} → ${body.trim().slice(0, 120)}`;
      } catch (err) {
        reason = (err as Error).message;
      }
      if (attempt < config.smokeAttempts) await new Promise((r) => setTimeout(r, attempt * 5_000));
    }
    console.log(`  ${passed ? c.green("✔") : c.red("✖")} ${check.path}${passed ? "" : c.dim(`  (${reason})`)}`);
    if (!passed) return `${check.path}: ${reason}`;
  }
  return null;
}

async function maybeRollback(config: DeployConfig, why: string): Promise<boolean> {
  if (config.rollbackOnFailure === "never") return false;
  const rollback =
    config.rollbackOnFailure === "auto" ||
    (
      await ask(`The new deployment is live but failing its smoke test (${why}).`, [
        { key: "rollback", label: "Roll back to the previous production deployment", auto: true },
        { key: "keep", label: "Keep it live (I'll look into it)" },
      ])
    ).key === "rollback";
  if (!rollback) return false;
  console.log(c.yellow("\n⏪ Rolling back production..."));
  await runCommand("npx", ["vercel", "rollback", "--yes", "--timeout", "3m", ...vercelScope()]);
  console.log(c.green("✅ Rollback complete."));
  return true;
}

async function acquireDeployLock(): Promise<(() => Promise<void>) | null> {
  const conn = await mysql.createConnection(dbConfig());
  try {
    const [rows] = await conn.query<mysql.RowDataPacket[]>("SELECT GET_LOCK('gomez_deploy', 0) AS got");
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
  console.log(c.green("✅ Lock acquired — no other deploy can start."));
  return async () => {
    await conn.query("SELECT RELEASE_LOCK('gomez_deploy')").catch(() => undefined);
    await conn.end().catch(() => undefined);
  };
}

// ── release notes / hooks ─────────────────────────────────────────────────────
async function announceRelease(version: string, release: ReturnType<typeof collectRelease>): Promise<void> {
  try {
    const notes = await writeReleaseNotes(release);
    console.log(`\n${c.bold(`🚀 Version ${version} — what's new`)}${release.base ? c.dim(` (since ${release.base})`) : ""}`);
    console.log(notes);
    if (await postReleaseNotesToSlack(`*:rocket: ${projectName} ${version} is live — what's new*\n${notes}`)) {
      console.log(c.green("📣 Release notes posted to Slack."));
    }
  } catch (e) {
    console.warn(c.yellow(`⚠️  Release notes skipped: ${(e as Error).message}`));
  }
}

async function runOptionalPostDeployHook(version: string): Promise<void> {
  const hooksPath = [path.resolve(process.cwd(), "deploy.hooks.ts"), path.resolve(process.cwd(), "scripts/deploy.hooks.ts")].find((p) =>
    fs.existsSync(p),
  );
  if (!hooksPath) return;
  try {
    const mod = (await import(pathToFileURL(hooksPath).href)) as { afterSuccessfulDeploy?: (v: string) => Promise<void> | void };
    if (typeof mod.afterSuccessfulDeploy === "function") await mod.afterSuccessfulDeploy(version);
  } catch (err) {
    console.warn(c.yellow(`⚠️  Post-deploy hook skipped: ${(err as Error).message}`));
  }
}

// ── cli ───────────────────────────────────────────────────────────────────────
type ParsedCli = {
  stampOnly: boolean;
  skipChecks: boolean;
  allowDirty: boolean;
  dryRun: boolean;
  yes: boolean;
  noReleaseNotes: boolean;
  explicitVersion: string;
  vercelArgs: string[];
};

const OWN_FLAGS = new Set(["--skip-checks", "--skip-tests", "--allow-dirty", "--dry-run", "--stamp-only", "--yes", "-y", "--no-release-notes"]);

export function parseCli(argv: string[]): ParsedCli {
  const filtered = argv.filter((arg) => !OWN_FLAGS.has(arg));
  const explicitVersion = filtered.find((arg) => !arg.startsWith("-")) ?? "";
  return {
    stampOnly: argv[0] === "--stamp-only",
    skipChecks:
      argv.includes("--skip-checks") ||
      argv.includes("--skip-tests") ||
      process.env.SKIP_DEPLOY_CHECKS === "1" ||
      process.env.SKIP_DEPLOY_CHECKS === "true",
    allowDirty: argv.includes("--allow-dirty"),
    dryRun: argv.includes("--dry-run"),
    yes: argv.includes("--yes") || argv.includes("-y"),
    noReleaseNotes: argv.includes("--no-release-notes"),
    explicitVersion,
    vercelArgs: explicitVersion ? filtered.filter((_, i) => i !== filtered.indexOf(explicitVersion)) : filtered,
  };
}

async function projectInfo(): Promise<Record<string, string>> {
  const branch = await git(["rev-parse", "--abbrev-ref", "HEAD"]).catch(() => "?");
  const commit = await git(["log", "-1", "--format=%h %s"]).catch(() => "?");
  const telegram = process.env.TELEGRAM_BOT_TOKEN?.trim() ? "terminal + Telegram" : "terminal";
  return {
    project: projectName,
    branch,
    commit: commit.length > 60 ? `${commit.slice(0, 57)}...` : commit,
    mode: isUnattended() ? "unattended (auto answers)" : "interactive",
    answers: telegram,
    node: process.version,
    started: new Date().toLocaleString(),
  };
}

export async function runDeployCli(argv = process.argv.slice(2)): Promise<void> {
  const config = await resolveDeployConfig();
  const cli = parseCli(argv);
  setUnattended(!(process.stdin.isTTY && process.stdout.isTTY) || cli.yes);
  cleanupScript = config.cleanupFixturesScript;

  // `npm run deploy:stamp-version -- 1.2.12`: only record the version (deploy already live).
  if (cli.stampOnly) {
    const v = (cli.explicitVersion || argv[1] || "").trim();
    if (!v) throw new Error("Usage: gomez-deploy --stamp-only <version>");
    dbConfig();
    const check = checkDeployVersion(v, await readAppVersion(config), config.versionPolicy);
    if (check.ok === false) throw new Error(check.reason);
    await writeAppVersion(check.version, config);
    console.log(`✅ app_version set to ${check.version}.`);
    return;
  }

  for (const line of bannerLines(await projectInfo())) console.log(line);
  installInterruptCleanup();
  dbConfig(); // validate DB env before the long checks

  let releaseLock: (() => Promise<void>) | null = null;
  try {
    if (config.deployLock && !cli.dryRun) releaseLock = await step("Deploy lock", acquireDeployLock);
    await step("Git: branch, secrets, sync", () => resolveGit(config, cli.allowDirty));
    const head = await git(["rev-parse", "--short", "HEAD"]);
    await notify(`🧪 <b>${tgSafe(projectName)} deploy</b>: checks started on <code>${head}</code>.`);
    if (config.requireVercelAuth) await step("Vercel login", assertVercelAuthenticated);
    await step("Database tables", () => assertRequiredTables(config.requiredTables));

    if (!cli.skipChecks) {
      const scripts = packageScripts();
      await step("api/index.ts inline (Vercel)", async () => {
        const inline = checkApiIndexInline();
        console.log(inline.report);
        if (!inline.ok) throw new Error("api/index.ts has relative runtime imports — inline the logic before deploying to Vercel.");
      });
      await step("Database migrations", () => checkMigrationsApplied(config));
      if (config.preferValidateAll && scripts["validate:all"]) {
        await step("validate:all", async () => {
          testsRunning = testsStarted = true;
          purged = false;
          try {
            await runCommand("npm", ["run", "validate:all"]);
          } finally {
            testsRunning = false;
            if (!interrupted) purgeTestData("Validation finished");
          }
        });
      } else {
        if (scripts.typecheck) await step("Typecheck", () => runCommand("npm", ["run", "typecheck"]));
        if (scripts.test) await step("Full test suite", () => runTests(scripts.test!));
      }
      if (config.localBuild && scripts.build) await step("Production build", () => runCommand("npm", ["run", "build"]));
      await step("Git re-check after the checks", () => assertGitReady(config, cli.allowDirty));
    } else {
      console.log(c.yellow("\n⚠️  Skipping pre-deploy checks (--skip-checks / SKIP_DEPLOY_CHECKS).\n"));
    }
    // Always: cheap and catches broken prod config.
    await step("Production env vars", () => checkProductionEnv(config));

    const currentVersion = await readAppVersion(config);
    stage = "version question";
    const deployVersion = cli.explicitVersion
      ? (() => {
          const check = checkDeployVersion(cli.explicitVersion, currentVersion, config.versionPolicy);
          if (check.ok === false) throw new Error(check.reason);
          return check.version;
        })()
      : await chooseVersion(currentVersion, config.versionPolicy);

    if (cli.dryRun) {
      printTimings();
      console.log(resultBanner(true, `Dry run: every check passed. Version ${deployVersion} was NOT uploaded.`));
      return;
    }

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
    await notify(`🚀 <b>${tgSafe(projectName)}</b>: checks passed, uploading ${deployVersion}…`);
    const deploymentUrl = await step(`Vercel production deploy ${deployVersion}`, () => vercelDeploy(config, vercelArgs, buildEnv));

    const smokeFailure = await step("Smoke tests (vercel curl)", () => smokeTest(config, deploymentUrl));
    if (smokeFailure) {
      stage = "rollback";
      const rolled = await maybeRollback(config, smokeFailure).catch((err) => {
        console.log(c.red(`❌ Rollback failed: ${(err as Error).message}. Run: npx vercel rollback`));
        return false;
      });
      throw new Error(
        `Smoke test failed (${smokeFailure}). ${rolled ? "Production was rolled back." : "Production was NOT rolled back — run: npx vercel rollback"} app_version unchanged.`,
      );
    }
    console.log(c.green("✅ Smoke test passed: health ok, app shell served."));

    const stamped = await step("Stamp app_version", () => stampAppVersionWithRetry(deployVersion, config));
    const release = collectRelease(); // before tagging: previous tag → HEAD
    if (config.gitTag) await step(`Git tag v${deployVersion}`, () => tagRelease(deployVersion));
    await notify(`🎉 <b>${tgSafe(projectName)} ${deployVersion} is live.</b>\n${deploymentUrl}`);
    if (config.releaseNotes && !cli.noReleaseNotes) await step("What's new", () => announceRelease(deployVersion, release));
    await runOptionalPostDeployHook(deployVersion);
    printTimings();
    console.log(
      resultBanner(true, `v${deployVersion} is live → ${deploymentUrl}${stamped ? "" : " (app_version NOT stamped)"}`),
    );
  } catch (err) {
    if (!interrupted) {
      if (testsStarted && !purged) purgeTestData("Deploy aborted");
      printTimings();
      await notifyAbort((err as Error).message);
    }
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
      // Ctrl+C: the signal handler owns the cleanup, message and exit.
      if (interrupted) return;
      console.error(resultBanner(false, `${error instanceof Error ? error.message : String(error)}\n  (during ${stage})`));
      process.exit(1);
    });
}
