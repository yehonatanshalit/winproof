#!/usr/bin/env node
import { execFileSync } from "node:child_process";

// Compare committed changes on this branch with its common ancestor with main.
// Uncommitted and untracked files are not included.
try {
  const output = execFileSync("git", ["diff", "--name-only", "--no-relative", "-z", "main...HEAD", "--"], {
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
    stdio: ["ignore", "pipe", "pipe"],
  });

  const files = output.split("\0").filter(Boolean).sort();
  const counts = new Map();

  for (const file of files) {
    const slash = file.indexOf("/");
    const folder = slash === -1 ? "(root)" : file.slice(0, slash);
    counts.set(folder, (counts.get(folder) ?? 0) + 1);
  }

  // Escape unusual filenames so each entry occupies exactly one output line.
  const display = (value) => (/[\u0000-\u001f\u007f]/u.test(value) ? JSON.stringify(value) : value);

  console.log(`Changed files (${files.length}):`);
  for (const file of files) console.log(display(file));

  console.log("\nChanged files by top-level folder:");
  for (const folder of [...counts.keys()].sort()) {
    console.log(`${display(folder)}: ${counts.get(folder)}`);
  }

  if (files.length === 0) console.log("(none)");
} catch (error) {
  console.error(`Unable to list changed files: ${error.stderr?.toString().trim() || error.message}`);
  process.exitCode = 1;
}
