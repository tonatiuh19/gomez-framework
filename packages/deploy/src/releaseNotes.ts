/**
 * "What's new" for the terminal after a successful deploy (ported from groundwork,
 * terminal only — no Slack). Covers commits since the previous v* tag.
 * Claude writes plain-language bullets when ANTHROPIC_API_KEY is set; otherwise
 * the commit subjects are listed. Never throws — notes never fail a deploy.
 */
import { spawnSync } from "node:child_process";

function git(args: string[]): string {
  const r = spawnSync("git", args, { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  return r.status === 0 ? String(r.stdout || "").trim() : "";
}

/** Files that say something to users (skip tests, lockfiles, migrations, docs, scripts, media). */
export function meaningfulFiles(files: string[]): string[] {
  return [...new Set(files)]
    .filter(
      (f) =>
        !/(\.test\.|\.spec\.|package-lock|^database\/|\.md$|^scripts\/|^packages\/deploy\/|\.ya?ml$|\.(pdf|png|jpe?g|webp|svg)$)/i.test(f),
    )
    .slice(0, 80);
}

/** Drop titles / dates / separators a model may add around the bullets. */
export function sanitizeReleaseNotes(text: string): string {
  return text
    .split("\n")
    .filter((l) => {
      const t = l.trim();
      if (/^[-–—_*]{3,}$/.test(t)) return false;
      if (/(release notes|what'?s new|is live)/i.test(t) && !/^[•\-*]\s/.test(t)) return false;
      return true;
    })
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function fallbackNotes(commits: string[]): string {
  return commits.length
    ? commits.map((s) => `• ${s}`).join("\n")
    : "• Behind-the-scenes improvements and fixes.";
}

export type ReleaseRange = { base: string; commits: string[]; files: string[]; diff: string };

/** Range from the latest v* tag before HEAD (or the whole history on the first release). */
export function collectRelease(): ReleaseRange {
  const base = git(["describe", "--tags", "--abbrev=0", "--match", "v*", "HEAD"]);
  const range = base ? `${base}..HEAD` : "HEAD";
  const commits = git(["log", "--no-merges", "--pretty=%s", range]).split("\n").filter(Boolean).slice(0, 40);
  const files = meaningfulFiles(
    (base ? git(["diff", "--name-only", base, "HEAD"]) : git(["ls-files"])).split("\n").filter(Boolean),
  );
  let diff = base && files.length ? git(["diff", "--unified=1", "--no-color", base, "HEAD", "--", ...files]) : "";
  if (diff.length > 60_000) diff = `${diff.slice(0, 60_000)}\n…(diff truncated)`;
  return { base, commits, files, diff };
}

const SYSTEM = `You write short "What's new" release notes after a production deploy of a web app.
You receive the commit messages and the code diff since the previous release. Describe ONLY what this diff changes.
Audience: non-technical staff. English only.
Rules: 1–8 bullets, each a plain-language benefit or fix, grouped by area with the area name first ("Admin: ...").
No file names, code, hashes, jargon, client names or personal data. Skip invisible refactors/tests/tooling.
If nothing user-visible changed, write exactly: "• Behind-the-scenes improvements and fixes."
Never invent features. Output ONLY the bullets (start each with "• "), no title or preamble.`;

export async function writeReleaseNotes(r: ReleaseRange): Promise<string> {
  const apiKey = String(process.env.ANTHROPIC_API_KEY || "").trim();
  if (!apiKey || (!r.diff && !r.commits.length)) return fallbackNotes(r.commits);
  try {
    const resp = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "x-api-key": apiKey, "anthropic-version": "2023-06-01", "content-type": "application/json" },
      body: JSON.stringify({
        model: String(process.env.ANTHROPIC_RELEASE_NOTES_MODEL || "").trim() || "claude-sonnet-5-5",
        max_tokens: 800,
        system: SYSTEM,
        messages: [
          {
            role: "user",
            content: `Commit messages:\n${r.commits.join("\n") || "(none)"}\n\nDiff since last release:\n${r.diff || "(none)"}`,
          },
        ],
      }),
      signal: AbortSignal.timeout(60_000),
    });
    if (!resp.ok) throw new Error(`Anthropic ${resp.status}`);
    const data = (await resp.json()) as { content?: Array<{ type: string; text?: string }> };
    const text = sanitizeReleaseNotes(
      (data.content || []).filter((x) => x.type === "text").map((x) => x.text || "").join(""),
    );
    return text || fallbackNotes(r.commits);
  } catch (e) {
    console.warn(`⚠️  AI release notes skipped: ${e instanceof Error ? e.message : String(e)}`);
    return fallbackNotes(r.commits);
  }
}

/** Optional: post to Slack when SLACK_BOT_TOKEN + SLACK_RELEASES_CHANNEL_ID are set. Never throws. */
export async function postReleaseNotesToSlack(text: string): Promise<boolean> {
  const token = String(process.env.SLACK_BOT_TOKEN || "").trim();
  const channel = String(process.env.SLACK_RELEASES_CHANNEL_ID || "").trim();
  if (!token || !channel) return false;
  try {
    const resp = await fetch("https://slack.com/api/chat.postMessage", {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json; charset=utf-8" },
      body: JSON.stringify({ channel, text, unfurl_links: false }),
      signal: AbortSignal.timeout(10_000),
    });
    const data = (await resp.json()) as { ok?: boolean; error?: string };
    if (!data.ok) throw new Error(data.error || `HTTP ${resp.status}`);
    return true;
  } catch (e) {
    console.warn(`⚠️  Slack release notes failed: ${e instanceof Error ? e.message : String(e)}`);
    return false;
  }
}
