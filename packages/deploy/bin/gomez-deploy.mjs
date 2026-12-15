#!/usr/bin/env node
/**
 * @tonatiuh19/gomez-deploy CLI entry.
 * Runs TypeScript via tsx so consumers do not need a prebuild step.
 */
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const cliPath = path.resolve(__dirname, "../src/cli.ts");
const require = createRequire(import.meta.url);

let tsxBin;
try {
  tsxBin = require.resolve("tsx/cli");
} catch {
  console.error(
    "❌ @tonatiuh19/gomez-deploy requires tsx. Run: npm install tsx",
  );
  process.exit(1);
}

const child = spawn(
  process.execPath,
  [tsxBin, cliPath, ...process.argv.slice(2)],
  {
    stdio: "inherit",
    env: process.env,
  },
);

child.on("exit", (code, signal) => {
  if (signal) {
    process.kill(process.pid, signal);
    return;
  }
  process.exit(code ?? 1);
});
