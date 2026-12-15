/** Big terminal banner for gomez-deploy (DISRUPTING LABS). Pure — unit tested. */

const FONT: Record<string, string[]> = {
  A: [" ███ ", "█   █", "█████", "█   █", "█   █"],
  B: ["████ ", "█   █", "████ ", "█   █", "████ "],
  D: ["████ ", "█   █", "█   █", "█   █", "████ "],
  G: [" ████", "█    ", "█  ██", "█   █", " ███ "],
  I: ["█████", "  █  ", "  █  ", "  █  ", "█████"],
  L: ["█    ", "█    ", "█    ", "█    ", "█████"],
  N: ["█   █", "██  █", "█ █ █", "█  ██", "█   █"],
  P: ["████ ", "█   █", "████ ", "█    ", "█    "],
  R: ["████ ", "█   █", "████ ", "█  █ ", "█   █"],
  S: [" ████", "█    ", " ███ ", "    █", "████ "],
  T: ["█████", "  █  ", "  █  ", "  █  ", "  █  "],
  U: ["█   █", "█   █", "█   █", "█   █", " ███ "],
  " ": ["  ", "  ", "  ", "  ", "  "],
};

/** Render text (letters from FONT only) into 5 rows of block glyphs. */
export function renderBigText(text: string): string[] {
  const rows = ["", "", "", "", ""];
  for (const ch of text.toUpperCase()) {
    const glyph = FONT[ch];
    if (!glyph) throw new Error(`banner font has no glyph for "${ch}"`);
    glyph.forEach((g, i) => (rows[i] += g + " "));
  }
  return rows.map((r) => r.replace(/\s+$/, ""));
}

export function colorEnabled(stream: NodeJS.WriteStream = process.stdout): boolean {
  if (process.env.NO_COLOR) return false;
  if (process.env.FORCE_COLOR) return true;
  return Boolean(stream.isTTY);
}

const GRADIENT = [51, 45, 39, 33, 99, 135, 171, 207];

export function paint(text: string, code: number, on = colorEnabled()): string {
  return on ? `\x1b[38;5;${code}m${text}\x1b[0m` : text;
}

export const c = {
  bold: (s: string) => (colorEnabled() ? `\x1b[1m${s}\x1b[0m` : s),
  dim: (s: string) => (colorEnabled() ? `\x1b[2m${s}\x1b[0m` : s),
  green: (s: string) => paint(s, 42),
  red: (s: string) => paint(s, 196),
  yellow: (s: string) => paint(s, 214),
  cyan: (s: string) => paint(s, 45),
};

export function bannerLines(info: Record<string, string>, on = colorEnabled()): string[] {
  const art = [...renderBigText("DISRUPTING"), "", ...renderBigText("LABS")];
  const painted = art.map((line, i) =>
    paint(line, GRADIENT[i % GRADIENT.length]!, on),
  );
  const width = Math.max(...art.map((l) => l.length));
  const rule = "═".repeat(width);
  const meta = Object.entries(info).map(
    ([k, v]) => `  ${k.padEnd(10)} ${v}`,
  );
  return ["", paint(rule, 39, on), ...painted, paint(rule, 39, on), ...meta, ""];
}

export function resultBanner(ok: boolean, message: string, on = colorEnabled()): string {
  const label = ok ? " DEPLOY SUCCEEDED " : " DEPLOY FAILED ";
  const line = "━".repeat(Math.max(label.length, message.length) + 4);
  const color = ok ? 42 : 196;
  return [
    "",
    paint(line, color, on),
    paint(`  ${label}`, color, on),
    `  ${message}`,
    paint(line, color, on),
    "",
  ].join("\n");
}
