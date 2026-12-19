#!/usr/bin/env node
// changed-folders.mjs
// Lists files changed relative to the base branch (default: main) and prints
// how many changed files are in each top-level folder. Files at the repository
// root are counted under "(root)". Usage: node changed-folders.mjs [base-ref]

import { execFileSync } from "node:child_process";

const base = process.argv[2] ?? "main";

function git(args) {
  return execFileSync("git", args, {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
}

// Prefer the local branch; fall back to origin/<branch> (common in CI checkouts).
function resolveBase(ref) {
  for (const candidate of [ref, `origin/${ref}`]) {
    try {
      git(["rev-parse", "--verify", "--quiet", `${candidate}^{commit}`]);
      return candidate;
    } catch {
      // Try the next candidate.
    }
  }
  throw new Error(`Could not find base ref "${ref}" or "origin/${ref}". Fetch it first.`);
}

function main() {
  const baseRef = resolveBase(base);

  // -z separates paths with NUL, so unusual file names are handled safely.
  // Git always prints forward slashes, on Windows as well as Linux and macOS.
  const files = git(["diff", "--name-only", "-z", `${baseRef}...HEAD`])
    .split("\0")
    .filter(Boolean);

  const counts = new Map();
  for (const file of files) {
    const slash = file.indexOf("/");
    const folder = slash === -1 ? "(root)" : file.slice(0, slash);
    counts.set(folder, (counts.get(folder) ?? 0) + 1);
  }

  const sorted = [...counts].sort(([a], [b]) => a.localeCompare(b));
  for (const [folder, count] of sorted) {
    console.log(`${folder}: ${count}`);
  }
  console.log(`Total: ${files.length}`);
}

try {
  main();
} catch (err) {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
}
