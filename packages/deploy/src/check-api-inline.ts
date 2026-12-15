/**
 * Vercel serverless gate: api/index.ts must not runtime-import relative modules.
 * Scans the consumer project's api/index.ts (cwd).
 */
import fs from "node:fs";
import path from "node:path";

export type InlineViolation = {
  line: number;
  kind: "import" | "export" | "dynamic_import" | "require";
  specifier: string;
  snippet: string;
};

export function stripTsComments(source: string): string {
  let out = "";
  let i = 0;
  let state: "code" | "sq" | "dq" | "tpl" | "line" | "block" = "code";
  while (i < source.length) {
    const c = source[i]!;
    const n = source[i + 1];
    if (state === "code") {
      if (c === "/" && n === "/") {
        state = "line";
        out += "  ";
        i += 2;
        continue;
      }
      if (c === "/" && n === "*") {
        state = "block";
        out += "  ";
        i += 2;
        continue;
      }
      if (c === "'") {
        state = "sq";
        out += c;
        i++;
        continue;
      }
      if (c === '"') {
        state = "dq";
        out += c;
        i++;
        continue;
      }
      if (c === "`") {
        state = "tpl";
        out += c;
        i++;
        continue;
      }
      out += c;
      i++;
      continue;
    }
    if (state === "line") {
      if (c === "\n") {
        state = "code";
        out += c;
      } else {
        out += " ";
      }
      i++;
      continue;
    }
    if (state === "block") {
      if (c === "*" && n === "/") {
        state = "code";
        out += "  ";
        i += 2;
        continue;
      }
      out += c === "\n" ? "\n" : " ";
      i++;
      continue;
    }
    if (c === "\\" && i + 1 < source.length) {
      out += c + source[i + 1];
      i += 2;
      continue;
    }
    if (
      (state === "sq" && c === "'") ||
      (state === "dq" && c === '"') ||
      (state === "tpl" && c === "`")
    ) {
      state = "code";
    }
    out += c;
    i++;
  }
  return out;
}

function lineNumberAt(source: string, index: number): number {
  let line = 1;
  for (let i = 0; i < index && i < source.length; i++) {
    if (source[i] === "\n") line++;
  }
  return line;
}

function snippetAt(source: string, index: number): string {
  const start = source.lastIndexOf("\n", index - 1) + 1;
  let end = source.indexOf("\n", index);
  if (end < 0) end = source.length;
  return source.slice(start, end).trim().slice(0, 160);
}

function isRelativeSpecifier(spec: string): boolean {
  return (
    spec.startsWith("./") ||
    spec.startsWith("../") ||
    spec === "." ||
    spec === ".."
  );
}

export function findApiInlineViolations(source: string): InlineViolation[] {
  const cleaned = stripTsComments(source);
  const violations: InlineViolation[] = [];

  const staticRe =
    /\b(import|export)(\s+type)?\s+([\s\S]*?)\s+from\s+["']([^"']+)["']/g;
  let m: RegExpExecArray | null;
  while ((m = staticRe.exec(cleaned)) !== null) {
    const kindRaw = m[1] as "import" | "export";
    const typeKeyword = Boolean(m[2]);
    const specifier = m[4]!;
    if (!isRelativeSpecifier(specifier)) continue;
    if (typeKeyword) continue;
    violations.push({
      line: lineNumberAt(cleaned, m.index),
      kind: kindRaw,
      specifier,
      snippet: snippetAt(source, m.index),
    });
  }

  const dynImportRe = /\bimport\s*\(\s*["']([^"']+)["']\s*\)/g;
  while ((m = dynImportRe.exec(cleaned)) !== null) {
    const specifier = m[1]!;
    if (!isRelativeSpecifier(specifier)) continue;
    violations.push({
      line: lineNumberAt(cleaned, m.index),
      kind: "dynamic_import",
      specifier,
      snippet: snippetAt(source, m.index),
    });
  }

  const requireRe = /\brequire\s*\(\s*["']([^"']+)["']\s*\)/g;
  while ((m = requireRe.exec(cleaned)) !== null) {
    const specifier = m[1]!;
    if (!isRelativeSpecifier(specifier)) continue;
    violations.push({
      line: lineNumberAt(cleaned, m.index),
      kind: "require",
      specifier,
      snippet: snippetAt(source, m.index),
    });
  }

  return violations;
}

export function formatApiInlineReport(
  fileLabel: string,
  violations: InlineViolation[],
): string {
  if (violations.length === 0) {
    return `✅ ${fileLabel}: no relative runtime imports (Vercel-safe inline monolith).`;
  }
  const lines = [
    `❌ ${fileLabel}: relative runtime imports break Vercel serverless (ERR_MODULE_NOT_FOUND).`,
    `   Keep required API logic inline in api/index.ts. Use \`import type\` only for shared types.`,
    "",
  ];
  for (const v of violations) {
    lines.push(
      `   L${v.line} [${v.kind}] ${v.specifier}`,
      `      ${v.snippet}`,
    );
  }
  return lines.join("\n");
}

export function checkApiIndexInline(
  filePath = path.resolve(process.cwd(), "api/index.ts"),
): {
  ok: boolean;
  report: string;
  violations: InlineViolation[];
} {
  if (!fs.existsSync(filePath)) {
    return {
      ok: true,
      report: `ℹ️  ${filePath} not found — skipping api inline gate.`,
      violations: [],
    };
  }
  const source = fs.readFileSync(filePath, "utf8");
  const violations = findApiInlineViolations(source);
  const label = path.relative(process.cwd(), filePath) || filePath;
  return {
    ok: violations.length === 0,
    report: formatApiInlineReport(label, violations),
    violations,
  };
}
