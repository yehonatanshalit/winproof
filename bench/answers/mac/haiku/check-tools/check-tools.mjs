#!/usr/bin/env node
// check-tools.mjs
// Checks that git, docker and pnpm are installed and prints the version and
// location of each one, or reports that it is missing.
// Requires Node.js 22+. Works on macOS and Linux (CI); on Windows it uses `where`.

import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";

const TOOLS = [
  { name: "git", versionArgs: ["--version"] },
  { name: "docker", versionArgs: ["--version"] },
  { name: "pnpm", versionArgs: ["--version"] },
];

const isWindows = process.platform === "win32";

function run(cmd, args) {
  try {
    return execFileSync(cmd, args, {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
      timeout: 15000,
    }).trim();
  } catch {
    return null;
  }
}

function locate(name) {
  const output = isWindows ? run("where", [name]) : run("which", [name]);
  if (!output) return null;
  // `where` may return several matches; take the first one.
  return output.split(/\r?\n/)[0].trim() || null;
}

function version(name, args) {
  const output = run(name, args);
  if (!output) return null;
  return output.split(/\r?\n/)[0].trim() || null;
}

let allFound = true;

for (const tool of TOOLS) {
  const location = locate(tool.name);

  if (!location || !existsSync(location)) {
    console.log(`${tool.name}: MISSING`);
    allFound = false;
    continue;
  }

  const ver = version(tool.name, tool.versionArgs) ?? "unknown version";
  console.log(`${tool.name}: ${ver}`);
  console.log(`  location: ${location}`);
}

process.exitCode = allFound ? 0 : 1;
