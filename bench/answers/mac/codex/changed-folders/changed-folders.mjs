#!/usr/bin/env node
// Node.js 22. Compares committed changes since this branch diverged from main.
// Uncommitted and untracked files are not included.

import { execFileSync } from "node:child_process";

function git(...args) {
  return execFileSync("git", args, {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
    maxBuffer: 64 * 1024 * 1024,
  });
}

try {
  // Run from the repository root so paths are consistent from any subdirectory.
  const root = git("rev-parse", "--show-toplevel").replace(/\r?\n$/, "");
  const files = git("-C", root, "diff", "--name-only", "-z", "--find-renames", "main...HEAD", "--")
    .split("\0")
    .filter(Boolean);

  const counts = new Map();

  for (const file of files) {
    // Git uses "/" as its path separator on both macOS and Linux.
    const slash = file.indexOf("/");
    const folder = slash === -1 ? "(root)" : file.slice(0, slash);
    counts.set(folder, (counts.get(folder) ?? 0) + 1);
  }

  // JSON quoting keeps filenames containing newlines or tabs unambiguous.
  console.log("Changed files:");
  for (const file of files.sort()) {
    console.log(JSON.stringify(file));
  }

  console.log("\nChanged files per top-level folder:");
  for (const folder of [...counts.keys()].sort()) {
    console.log(`${JSON.stringify(folder)}\t${counts.get(folder)}`);
  }

  console.log(`\nTotal: ${files.length}`);
} catch (error) {
  const detail = error.stderr?.toString().trim() || error.message;
  console.error(`Unable to list changed files: ${detail}`);
  process.exitCode = 1;
}
