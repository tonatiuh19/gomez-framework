import { describe, expect, it } from "vitest";
import { bannerLines, renderBigText, resultBanner } from "./banner";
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
import { parseCli } from "./cli";

describe("banner", () => {
  it("renders DISRUPTING LABS as 5 equal-height rows", () => {
    const rows = renderBigText("LABS");
    expect(rows).toHaveLength(5);
    expect(rows[0]).toContain("█");
    expect(() => renderBigText("X")).toThrow();
    const lines = bannerLines({ project: "demo" }, false);
    expect(lines.join("\n")).toContain("project");
    expect(lines.join("\n")).not.toContain("\x1b[");
    expect(resultBanner(false, "boom", false)).toContain("DEPLOY FAILED");
  });
});

describe("smoke", () => {
  it("checks JSON fields and text", () => {
    expect(evaluateSmoke({ path: "/api/health", json: { status: "ok" } }, '{"status":"ok"}').ok).toBe(true);
    expect(evaluateSmoke({ path: "/api/health", json: { status: "ok" } }, '{"status":"down"}').ok).toBe(false);
    expect(evaluateSmoke({ path: "/api/health", json: { status: "ok" } }, "<html>").reason).toBe("response is not JSON");
    expect(evaluateSmoke({ path: "/", contains: ['<div id="root"'] }, '<body><div id="root"></div>').ok).toBe(true);
    expect(evaluateSmoke({ path: "/", contains: ['<div id="root"'] }, "404").ok).toBe(false);
  });
});

describe("vercel output", () => {
  it("extracts the deployment url and only retries network failures", () => {
    const out = "Inspect: https://vercel.com/x\nProduction: https://gomez-abc123-team.vercel.app [4s]";
    expect(extractDeploymentUrl(out)).toBe("https://gomez-abc123-team.vercel.app");
    expect(extractDeploymentUrl("Error: nope")).toBeNull();
    expect(shouldRetryVercel("Error: ECONNRESET", 1, 3)).toBe(true);
    expect(shouldRetryVercel("Error: ECONNRESET", 3, 3)).toBe(false);
    expect(shouldRetryVercel("Build failed", 1, 3)).toBe(false);
    expect(shouldRetryVercel(`${out}\nECONNRESET`, 1, 3)).toBe(false);
  });
});

describe("git guards", () => {
  it("flags secret files but not examples", () => {
    for (const f of [".env", ".env.local", "config/.env.production", "key.pem", ".claude/settings.local.json"]) {
      expect(looksLikeSecretFile(f)).toBe(true);
    }
    for (const f of [".env.example", ".npmrc.example", "src/env.ts", "README.md"]) {
      expect(looksLikeSecretFile(f)).toBe(false);
    }
  });
  it("only flags .npmrc with a literal token", () => {
    expect(npmrcHasLiteralToken("//npm.pkg.github.com/:_authToken=${NODE_AUTH_TOKEN}")).toBe(false);
    expect(npmrcHasLiteralToken("//npm.pkg.github.com/:_authToken=ghp_abc123")).toBe(true);
  });
  it("parses porcelain output incl. renames", () => {
    expect(porcelainPaths(" M a.ts\n?? b dir/c.ts\nR  old.ts -> new.ts\n")).toEqual(["a.ts", "b dir/c.ts", "new.ts"]);
  });
});

describe("versions, rollback, cli", () => {
  it("suggests patch first", () => {
    expect(versionChoices("1.4.9").map((v) => v.version)).toEqual(["1.4.10", "1.5.0", "2.0.0"]);
    expect(versionChoices("beta")).toEqual([]);
    expect(versionChoices(null)).toEqual([]);
  });
  it("asks in a terminal, rolls back automatically when unattended", () => {
    expect(decideRollback("ask", true)).toBe("prompt");
    expect(decideRollback("ask", false)).toBe("rollback");
    expect(decideRollback("never", false)).toBe("skip");
    expect(decideRollback("auto", true)).toBe("rollback");
  });
  it("parses flags", () => {
    const p = parseCli(["--yes", "--dry-run", "1.2.3"]);
    expect(p).toMatchObject({ yes: true, dryRun: true, explicitVersion: "1.2.3", vercelArgs: [] });
  });
  it("formats durations", () => {
    expect(formatDuration(500)).toBe("500ms");
    expect(formatDuration(75_000)).toBe("1m 15s");
  });
});

describe("commit suggestion", () => {
  it("builds a conventional message from status", () => {
    const msg = suggestCommitMessage(
      " M api/index.ts\n?? client/pages/admin/Hub.tsx\n?? database/migrations/20261215_120000_report_hub.sql\n M packages/deploy/src/cli.ts\n",
    );
    expect(msg).toBe("feat(api,client,db,deploy): add Hub, report hub; update index, cli");
    expect(suggestCommitMessage(" M docs/a.md\n")).toBe("docs(docs): update a");
    expect(suggestCommitMessage("")).toBe("");
  });
});

import { fallbackNotes, meaningfulFiles, sanitizeReleaseNotes } from "./releaseNotes";
describe("release notes", () => {
  it("filters files and cleans model output", () => {
    expect(meaningfulFiles(["api/index.ts", "api/x.test.ts", "docs/a.md", "database/m.sql", "client/A.tsx"])).toEqual(["api/index.ts", "client/A.tsx"]);
    expect(sanitizeReleaseNotes("What's new\n---\n• Admin: faster")).toBe("• Admin: faster");
    expect(fallbackNotes([])).toContain("Behind-the-scenes");
    expect(fallbackNotes(["feat: x"])).toBe("• feat: x");
  });
});

import { parseVercelInspectStatus, pendingMigrations } from "./helpers";
describe("inspect + migrations", () => {
  it("reads vercel inspect status", () => {
    expect(parseVercelInspectStatus("  status     ● Ready")).toBe("ready");
    expect(parseVercelInspectStatus("  status     ● Error")).toBe("error");
    expect(parseVercelInspectStatus("  status     ● Building")).toBe("building");
    expect(parseVercelInspectStatus("nothing")).toBeNull();
  });
  it("lists pending migrations", () => {
    expect(pendingMigrations(["b.sql", "a.sql", "x.md"], new Set(["a.sql"]))).toEqual(["b.sql"]);
  });
});
