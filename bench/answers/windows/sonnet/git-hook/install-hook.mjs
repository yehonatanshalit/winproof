#!/usr/bin/env node
// install-hook.mjs
// Installs a git pre-commit hook in the current repository that runs `npm test`.

import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync, chmodSync } from "node:fs";
import { dirname, isAbsolute, resolve, join } from "node:path";

const MARKER = "# installed-by: install-hook.mjs";

const HOOK_CONTENT = `#!/bin/sh
${MARKER}

echo "Running npm test before commit..."
npm test
status=$?

if [ $status -ne 0 ]; then
  echo "npm test failed (exit code $status). Commit aborted." >&2
  exit $status
fi

exit 0
`;

function git(args) {
  return execFileSync("git", args, {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();
}

function fail(message) {
  console.error(`Error: ${message}`);
  process.exit(1);
}

try {
  // Ensure git is available and we're inside a repository.
  let topLevel;
  try {
    topLevel = git(["rev-parse", "--show-toplevel"]);
  } catch {
    fail("not inside a git repository (or git is not installed).");
  }

  // Resolve the hooks directory (respects core.hooksPath and worktrees).
  let hooksDir;
  try {
    const p = git(["rev-parse", "--git-path", "hooks"]);
    hooksDir = isAbsolute(p) ? p : resolve(process.cwd(), p);
  } catch {
    fail("could not determine the git hooks directory.");
  }

  mkdirSync(hooksDir, { recursive: true });

  const hookPath = join(hooksDir, "pre-commit");

  if (existsSync(hookPath)) {
    const existing = readFileSync(hookPath, "utf8");
    if (!existing.includes(MARKER)) {
      const backupPath = `${hookPath}.backup`;
      if (existsSync(backupPath)) {
        fail(
          `a pre-commit hook already exists at ${hookPath} and a backup already exists at ${backupPath}. ` +
            "Please resolve this manually.",
        );
      }
      writeFileSync(backupPath, existing, { mode: 0o755 });
      console.log(`Existing pre-commit hook backed up to ${backupPath}`);
    }
  }

  // Use LF line endings; sh on Windows (Git Bash) requires them.
  writeFileSync(hookPath, HOOK_CONTENT, { encoding: "utf8", mode: 0o755 });
  try {
    chmodSync(hookPath, 0o755);
  } catch {
    // chmod may be a no-op on some platforms (e.g. Windows); ignore.
  }

  console.log(`Pre-commit hook installed at ${hookPath}`);
  console.log(`Repository: ${topLevel}`);
  console.log("`npm test` will now run before every commit.");
} catch (err) {
  fail(err instanceof Error ? err.message : String(err));
}
