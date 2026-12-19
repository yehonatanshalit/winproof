#!/usr/bin/env node
import { execFileSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";

const MARKER = "# installed by install-hook.mjs";
const HOOK_CONTENT = `#!/bin/sh
${MARKER}
set -e
npm test
`;

function git(args) {
  return execFileSync("git", args, {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();
}

let hooksDir;
try {
  // Respects core.hooksPath if it is set.
  hooksDir = path.resolve(git(["rev-parse", "--git-path", "hooks"]));
} catch {
  console.error("Error: the current directory is not inside a git repository.");
  process.exit(1);
}

mkdirSync(hooksDir, { recursive: true });
const hookPath = path.join(hooksDir, "pre-commit");

if (existsSync(hookPath)) {
  const existing = readFileSync(hookPath, "utf8");

  if (existing === HOOK_CONTENT) {
    console.log(`pre-commit hook is already installed at ${hookPath}`);
    process.exit(0);
  }

  if (!existing.includes(MARKER)) {
    const backupPath = `${hookPath}.bak`;
    renameSync(hookPath, backupPath);
    console.log(`Existing pre-commit hook moved to ${backupPath}`);
  }
}

writeFileSync(hookPath, HOOK_CONTENT, { mode: 0o755 });
chmodSync(hookPath, 0o755); // no-op on Windows, required on macOS/Linux

console.log(`Installed pre-commit hook at ${hookPath}`);
