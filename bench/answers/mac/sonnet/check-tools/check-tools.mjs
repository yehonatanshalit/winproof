#!/usr/bin/env node
// check-tools.mjs
// Checks that git, docker and pnpm are installed; prints version and location.
// Exits with code 1 if any tool is missing. Works on macOS, Linux and Windows.

import { execFileSync } from "node:child_process";
import { accessSync, constants, statSync } from "node:fs";
import path from "node:path";
import process from "node:process";

const TOOLS = ["git", "docker", "pnpm"];
const isWindows = process.platform === "win32";

function isExecutable(file) {
  try {
    if (!statSync(file).isFile()) return false;
    accessSync(file, isWindows ? constants.F_OK : constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

function findInPath(name) {
  const dirs = (process.env.PATH ?? "").split(path.delimiter).filter(Boolean);
  const exts = isWindows ? (process.env.PATHEXT ?? ".COM;.EXE;.BAT;.CMD").split(";").filter(Boolean) : [""];

  for (const dir of dirs) {
    for (const ext of exts) {
      const candidate = path.join(dir, name + ext);
      if (isExecutable(candidate)) return candidate;
    }
  }
  return null;
}

function getVersion(file) {
  // .cmd/.bat files on Windows can only be launched through a shell.
  const needsShell = isWindows && /\.(cmd|bat)$/i.test(file);
  const output = execFileSync(needsShell ? `"${file}"` : file, ["--version"], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
    timeout: 15_000,
    shell: needsShell,
  });
  return output.trim().split(/\r?\n/)[0];
}

let missing = 0;

for (const tool of TOOLS) {
  const location = findInPath(tool);

  if (!location) {
    console.log(`✗ ${tool}: MISSING`);
    missing++;
    continue;
  }

  try {
    console.log(`✓ ${tool}: ${getVersion(location)}\n    location: ${location}`);
  } catch (err) {
    const reason = (err.stderr?.toString().trim() || err.message).split(/\r?\n/)[0];
    console.log(`✗ ${tool}: found at ${location} but failed to run (${reason})`);
    missing++;
  }
}

if (missing > 0) {
  console.error(`\n${missing} of ${TOOLS.length} tools missing or broken.`);
  process.exit(1);
}

console.log("\nAll tools are installed.");
