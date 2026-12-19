#!/usr/bin/env node
// changed-folders.mjs
// Lists files changed relative to the main branch and prints how many
// changed files each top-level folder contains. Files at the repository
// root are reported under "(root)".

import { execFileSync } from "node:child_process";

const BASE_BRANCH = "main";

function getChangedFiles() {
  // -z gives NUL-separated, unquoted paths, so unusual file names are safe.
  // "main...HEAD" diffs against the merge base, i.e. the changes made on the
  // current branch since it diverged from main.
  const output = execFileSync("git", ["diff", "--name-only", "-z", `${BASE_BRANCH}...HEAD`], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
  return output.split("\0").filter(Boolean);
}

function countByTopLevelFolder(files) {
  const counts = new Map();
  for (const file of files) {
    // Git always uses forward slashes in paths, including on Windows.
    const slash = file.indexOf("/");
    const folder = slash === -1 ? "(root)" : file.slice(0, slash);
    counts.set(folder, (counts.get(folder) ?? 0) + 1);
  }
  return counts;
}

function main() {
  let files;
  try {
    files = getChangedFiles();
  } catch (err) {
    console.error(`Failed to list changed files against "${BASE_BRANCH}".`);
    console.error("Make sure this is a git repository and that the branch exists.");
    const detail = err.stderr ? err.stderr.toString().trim() : err.message;
    if (detail) console.error(detail);
    process.exitCode = 1;
    return;
  }

  if (files.length === 0) {
    console.log(`No files changed compared with ${BASE_BRANCH}.`);
    return;
  }

  const counts = countByTopLevelFolder(files);
  const folders = [...counts.keys()].sort((a, b) => a.localeCompare(b));

  console.log(`Changed files compared with ${BASE_BRANCH}: ${files.length}`);
  for (const folder of folders) {
    console.log(`${String(counts.get(folder)).padStart(5)}  ${folder}`);
  }
}

main();
