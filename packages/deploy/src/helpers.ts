/** Pure deploy helpers — no I/O, unit tested. */
import { formatSemver, parseSemver } from "./version";

export type SmokeCheck = {
  /** Path on the deployment, e.g. /api/health */
  path: string;
  /** JSON body must contain these key/value pairs (shallow). */
  json?: Record<string, unknown>;
  /** Text body must contain every one of these substrings. */
  contains?: string[];
};

export function evaluateSmoke(
  check: SmokeCheck,
  body: string,
): { ok: boolean; reason?: string } {
  if (check.json) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(body);
    } catch {
      return { ok: false, reason: "response is not JSON" };
    }
    if (!parsed || typeof parsed !== "object") {
      return { ok: false, reason: "response JSON is not an object" };
    }
    for (const [k, v] of Object.entries(check.json)) {
      if ((parsed as Record<string, unknown>)[k] !== v) {
        return { ok: false, reason: `expected ${k}=${JSON.stringify(v)}` };
      }
    }
  }
  for (const needle of check.contains ?? []) {
    if (!body.includes(needle)) {
      return { ok: false, reason: `missing ${JSON.stringify(needle)}` };
    }
  }
  return { ok: true };
}

/** Pull the deployment URL vercel prints on stdout. */
export function extractDeploymentUrl(output: string): string | null {
  const matches = output.match(/https:\/\/[a-z0-9.-]+\.vercel\.app/gi);
  return matches ? matches[matches.length - 1]! : null;
}

const SECRET_PATTERNS: RegExp[] = [
  /(^|\/)\.env(\.(?!example$|sample$|template$)[^/]+)?$/,
  /\.pem$/,
  /\.p12$/,
  /\.key$/,
  /(^|\/)id_(rsa|ed25519)$/,
  /(^|\/)credentials\.json$/,
  /(^|\/)service-account[^/]*\.json$/,
  /(^|\/)\.claude\/settings\.local\.json$/,
];

export function looksLikeSecretFile(file: string): boolean {
  return SECRET_PATTERNS.some((re) => re.test(file));
}

/** .npmrc is fine when tokens come from env (`_authToken=${NODE_AUTH_TOKEN}`). */
export function npmrcHasLiteralToken(content: string): boolean {
  return /_auth(Token)?\s*=\s*(?!\$\{)\S+/.test(content);
}

/** Parse `git status --porcelain` into paths. */
export function porcelainPaths(status: string): string[] {
  return status
    .split("\n")
    .filter((l) => l.trim())
    .map((l) => l.slice(3).replace(/^"|"$/g, ""))
    .map((p) => (p.includes(" -> ") ? p.split(" -> ")[1]! : p));
}

export type VersionChoice = { label: string; version: string };

/** Suggested next versions (patch first). Empty when current is not semver. */
export function versionChoices(current: string | null): VersionChoice[] {
  const parts = current ? parseSemver(current) : null;
  if (!parts) return [];
  const [ma, mi, pa] = parts;
  return [
    { label: "patch", version: formatSemver([ma, mi, pa + 1]) },
    { label: "minor", version: formatSemver([ma, mi + 1, 0]) },
    { label: "major", version: formatSemver([ma + 1, 0, 0]) },
  ];
}

export function formatDuration(ms: number): string {
  if (ms < 1000) return `${ms}ms`;
  const s = Math.round(ms / 1000);
  return s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${s % 60}s`;
}

export type RollbackMode = "ask" | "auto" | "never";

/** ask in a terminal, auto when unattended (unless the config says never). */
export function decideRollback(
  mode: RollbackMode,
  interactive: boolean,
): "prompt" | "rollback" | "skip" {
  if (mode === "never") return "skip";
  if (mode === "auto") return "rollback";
  return interactive ? "prompt" : "rollback";
}

/** Only retry `vercel --prod` when no deployment was created (network loss). */
export function shouldRetryVercel(output: string, attempt: number, max: number): boolean {
  if (attempt >= max) return false;
  if (extractDeploymentUrl(output)) return false;
  return /ECONNRESET|ETIMEDOUT|ENOTFOUND|EAI_AGAIN|socket hang up|network|fetch failed/i.test(
    output,
  );
}

const SCOPES: Array<[RegExp, string]> = [
  [/^api\//, "api"],
  [/^client\//, "client"],
  [/^shared\//, "shared"],
  [/^database\//, "db"],
  [/^packages\/([^/]+)\//, "$1"],
  [/^scripts\//, "scripts"],
  [/^docs\/|\.md$/, "docs"],
  [/^\.github\//, "ci"],
];

function scopeOf(file: string): string {
  for (const [re, name] of SCOPES) {
    const m = file.match(re);
    if (m) return name.replace("$1", m[1] ?? "");
  }
  return "config";
}

function topicOf(file: string): string {
  const base = file.split("/").pop() ?? file;
  return base
    .replace(/\.(integration\.)?(test|spec)\.[jt]sx?$/, "")
    .replace(/\.[^.]+$/, "")
    .replace(/^\d{8}_\d{6}_/, "")
    .replace(/[-_ ]+/g, " ")
    .trim();
}

/**
 * Conventional-commit suggestion from `git status --porcelain`.
 * feat when files were added, docs/test when only those changed, else chore.
 */
export function suggestCommitMessage(status: string): string {
  const lines = status.split("\n").filter((l) => l.trim());
  if (!lines.length) return "";
  const entries = lines.map((l) => ({
    added: l.startsWith("??") || l[0] === "A",
    file: porcelainPaths(l)[0]!,
  }));
  const RANK = ["api", "client", "db", "shared"];
  const rank = (f: string) => {
    const sc = scopeOf(f);
    const i = RANK.indexOf(sc);
    if (i >= 0) return i;
    return sc === "config" || sc === "docs" || sc === "ci" || /(^|\/)\./.test(f) ? 99 : 10;
  };
  entries.sort((a, b) => rank(a.file) - rank(b.file));
  const hasCode = entries.some((e) => rank(e.file) < 99);
  const keep = (f: string) => !hasCode || rank(f) < 99;
  const files = entries.map((e) => e.file);
  const scopes = [...new Set(files.map(scopeOf))].slice(0, 4);
  const onlyDocs = files.every((f) => scopeOf(f) === "docs");
  const onlyTests = files.every((f) => /\.(test|spec)\.[jt]sx?$/.test(f));
  const type = onlyDocs ? "docs" : onlyTests ? "test" : entries.some((e) => e.added) ? "feat" : "chore";

  const pick = (list: string[]) => [...new Set(list.map(topicOf).filter(Boolean))].slice(0, 3);
  const added = pick(entries.filter((e) => e.added && keep(e.file) && !/\.(pdf|png|jpe?g)$/i.test(e.file)).map((e) => e.file));
  const updated = pick(entries.filter((e) => !e.added && keep(e.file)).map((e) => e.file));
  const parts: string[] = [];
  if (added.length) parts.push(`add ${added.join(", ")}`);
  if (updated.length) parts.push(`update ${updated.join(", ")}`);
  const shown = new Set([...added, ...updated]).size;
  const rest = files.length - shown;
  return `${type}(${scopes.join(",")}): ${parts.join("; ")}${rest > 0 ? ` (+${rest} more)` : ""}`;
}

/** "● Ready" / "● Error" / "● Building" from `vercel inspect`. null = could not tell. */
export function parseVercelInspectStatus(output: string): "ready" | "error" | "building" | null {
  const m = output.match(/status\s+●?\s*(\w+)/i);
  if (!m) return null;
  const st = m[1]!.toLowerCase();
  if (st === "ready") return "ready";
  if (st === "error" || st === "canceled" || st === "cancelled") return "error";
  return "building";
}

export const NETWORK_ERROR = /fetch failed|ECONNRESET|ETIMEDOUT|ENOTFOUND|EAI_AGAIN|socket hang up|network/i;

/** Migration files not recorded as applied. */
export function pendingMigrations(files: string[], applied: Set<string>): string[] {
  return files.filter((f) => f.endsWith(".sql") && !applied.has(f)).sort();
}
