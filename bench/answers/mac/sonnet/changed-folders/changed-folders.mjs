#!/usr/bin/env node
// changed-folders.mjs
// Lists files changed compared with the main branch and prints the number of
// changed files in each top-level folder. Requires Node.js 22+ and git.
//
// Usage: node changed-folders.mjs [baseRef]
//   baseRef defaults to the BASE_REF env var, otherwise origin/main, then main.

import { execFileSync } from "node:child_process";

const ROOT_LABEL = "(root)";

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

function resolveBase() {
  const requested = process.argv[2] ?? process.env.BASE_REF;
  const candidates = requested ? [requested] : ["origin/main", "main", "origin/master", "master"];

  for (const ref of candidates) {
    if (refExists(ref)) return ref;
  }
  throw new Error(
    `Could not find the base branch (tried: ${candidates.join(", ")}). ` +
      `In CI, make sure the main branch is fetched (e.g. fetch-depth: 0).`,
  );
}

function main() {
  try {
    git(["rev-parse", "--is-inside-work-tree"]);
  } catch {
    console.error("Error: not inside a git repository.");
    process.exit(1);
  }

  const base = resolveBase();

  let mergeBase;
  try {
    mergeBase = git(["merge-base", base, "HEAD"]).trim();
  } catch {
    console.error(
      `Error: no common ancestor between ${base} and HEAD. ` +
        `If this is a shallow clone, fetch more history (e.g. fetch-depth: 0).`,
    );
    process.exit(1);
  }

  // Committed changes on this branch plus uncommitted changes to tracked files.
  // -z gives NUL-separated, unquoted paths (safe for spaces/unicode).
  const files = new Set(git(["diff", "--name-only", "-z", "--no-renames", mergeBase]).split("\0").filter(Boolean));

  // Include untracked (but not ignored) files.
  git(["ls-files", "--others", "--exclude-standard", "-z"])
    .split("\0")
    .filter(Boolean)
    .forEach((f) => files.add(f));

  if (files.size === 0) {
    console.log(`No files changed compared with ${base}.`);
    return;
  }

  const counts = new Map();
  for (const file of files) {
    // git always outputs forward slashes, on every platform.
    const slash = file.indexOf("/");
    const folder = slash === -1 ? ROOT_LABEL : file.slice(0, slash);
    counts.set(folder, (counts.get(folder) ?? 0) + 1);
  }

  const rows = [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  const width = Math.max(...rows.map(([name]) => name.length));

  console.log(`Changed files compared with ${base} (${files.size} total):\n`);
  for (const [name, count] of rows) {
    console.log(`${name.padEnd(width)}  ${count}`);
  }
}

try {
  main();
} catch (err) {
  console.error(`Error: ${err.message}`);
  process.exit(1);
}
