#!/usr/bin/env node
// changed-folders.mjs
// Lists files changed compared with the main branch and prints the number of
// changed files in each top-level folder.
//
// Usage: node changed-folders.mjs [baseBranch]
//   baseBranch defaults to "main" (falls back to "origin/main", then "master").

import { execFileSync } from "node:child_process";
import process from "node:process";

function git(args) {
  return execFileSync("git", args, {
    encoding: "utf8",
    maxBuffer: 256 * 1024 * 1024,
    stdio: ["ignore", "pipe", "pipe"],
  });
}

function refExists(ref) {
  try {
    git(["rev-parse", "--verify", "--quiet", `${ref}^{commit}`]);
    return true;
  } catch {
    return false;
  }
}

function resolveBase(requested) {
  const candidates = requested ? [requested] : ["main", "origin/main", "master", "origin/master"];
  for (const ref of candidates) {
    if (refExists(ref)) return ref;
  }
  throw new Error(`Could not find base branch (tried: ${candidates.join(", ")}).`);
}

function main() {
  try {
    git(["rev-parse", "--is-inside-work-tree"]);
  } catch {
    console.error("Error: not inside a git repository.");
    process.exit(1);
  }

  let base;
  try {
    base = resolveBase(process.argv[2]);
  } catch (err) {
    console.error(`Error: ${err.message}`);
    process.exit(1);
  }

  // Merge base: changes on this branch since it diverged from base.
  let mergeBase;
  try {
    mergeBase = git(["merge-base", base, "HEAD"]).trim();
  } catch {
    mergeBase = base;
  }

  const files = new Set();

  // Committed changes + uncommitted changes to tracked files (vs. merge base).
  // -z gives NUL-separated, unquoted paths; --no-renames lists both sides.
  const diff = git(["diff", "--name-only", "--no-renames", "-z", mergeBase]);
  for (const f of diff.split("\0")) if (f) files.add(f);

  // Untracked (not ignored) files.
  const untracked = git(["ls-files", "--others", "--exclude-standard", "-z"]);
  for (const f of untracked.split("\0")) if (f) files.add(f);

  const sorted = [...files].sort();

  console.log(`Base: ${base}`);
  console.log(`Changed files (${sorted.length}):`);
  for (const f of sorted) console.log(`  ${f}`);

  const counts = new Map();
  for (const f of sorted) {
    const idx = f.indexOf("/");
    const folder = idx === -1 ? "(root)" : f.slice(0, idx);
    counts.set(folder, (counts.get(folder) ?? 0) + 1);
  }

  console.log("\nChanged files per top-level folder:");
  if (counts.size === 0) {
    console.log("  (no changes)");
    return;
  }
  const rows = [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  const width = Math.max(...rows.map(([name]) => name.length));
  for (const [name, count] of rows) {
    console.log(`  ${name.padEnd(width)}  ${count}`);
  }
}

main();
