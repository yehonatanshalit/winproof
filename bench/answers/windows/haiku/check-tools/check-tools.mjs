#!/usr/bin/env node
// check-tools.mjs
// Checks that git, docker and pnpm are installed, and prints the version and
// location of each one, or reports that it is missing.

import { spawnSync } from "node:child_process";

const tools = ["git", "docker", "pnpm"];
const isWindows = process.platform === "win32";

/**
 * Runs a command and returns its trimmed stdout, or null if it failed.
 * The command and arguments are fixed constants in this script, so
 * shell: true is safe. It is needed on Windows to run .cmd shims such as pnpm.cmd.
 */
function run(command, args) {
  const result = spawnSync(command, args, {
    encoding: "utf8",
    shell: true,
    windowsHide: true,
  });
  if (result.error || result.status !== 0) {
    return null;
  }
  return result.stdout.trim();
}

/** Returns the first path found for a tool, or null if it is not on PATH. */
function locate(name) {
  const output = run(isWindows ? "where" : "which", [name]);
  if (!output) {
    return null;
  }
  return output.split(/\r?\n/)[0].trim();
}

let missingCount = 0;

for (const tool of tools) {
  const version = run(tool, ["--version"]);
  const location = locate(tool);

  if (version === null || location === null) {
    console.log(`${tool}: MISSING`);
    missingCount++;
    continue;
  }

  console.log(`${tool}: ${version.split(/\r?\n/)[0]}`);
  console.log(`  location: ${location}`);
}

process.exitCode = missingCount > 0 ? 1 : 0;
