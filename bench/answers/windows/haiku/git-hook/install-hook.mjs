#!/usr/bin/env node
// install-hook.mjs
// Installs a git pre-commit hook in the current repository that runs `npm test`
// before every commit. Requires Node.js 22+ and git on PATH.
//
// Usage: node install-hook.mjs [--force]
//   --force  Replace an existing pre-commit hook that this script did not create.

import { execFileSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import process from "node:process";

const MARKER = "# managed-by: install-hook.mjs";
const HOOK_CONTENT = `#!/bin/sh
${MARKER}
# Run the test suite before every commit; a failing test aborts the commit.
exec npm test
`;

function git(args) {
  return execFileSync("git", args, {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();
}

function main() {
  const force = process.argv.includes("--force");

  let repoRoot;
  let hooksDir;
  try {
    repoRoot = git(["rev-parse", "--show-toplevel"]);
    // Honors core.hooksPath and linked worktrees.
    hooksDir = resolve(git(["rev-parse", "--git-path", "hooks"]));
  } catch {
    console.error("Error: not inside a git repository, or git is not installed.");
    process.exitCode = 1;
    return;
  }

  if (!existsSync(join(repoRoot, "package.json"))) {
    console.warn("Warning: no package.json found at the repository root; `npm test` will fail on commit.");
  }

  const hookPath = join(hooksDir, "pre-commit");

  if (existsSync(hookPath)) {
    const existing = readFileSync(hookPath, "utf8");
    if (existing === HOOK_CONTENT) {
      console.log(`Pre-commit hook already installed: ${hookPath}`);
      return;
    }
    if (!existing.includes(MARKER) && !force) {
      console.error(`Refusing to overwrite existing hook: ${hookPath}\n` + "Re-run with --force to replace it.");
      process.exitCode = 1;
      return;
    }
  }

  mkdirSync(hooksDir, { recursive: true });
  writeFileSync(hookPath, HOOK_CONTENT, { encoding: "utf8" });

  // Git hooks must be executable on POSIX systems. On Windows, Git for Windows
  // runs hooks through its bundled sh, so the mode change is harmless there.
  try {
    chmodSync(hookPath, 0o755);
  } catch (err) {
    console.warn(`Warning: could not set executable bit on ${hookPath}: ${err.message}`);
  }

  console.log(`Installed pre-commit hook: ${hookPath}`);
  console.log("Every commit will now run `npm test` first.");
}

main();
