#!/usr/bin/env node
// check-tools.mjs - checks that git, docker and pnpm are installed.
// Prints the version and location of each tool, or reports it as missing.
// Exits with code 1 if any tool is missing.

import { spawnSync } from "node:child_process";

const isWindows = process.platform === "win32";
const tools = ["git", "docker", "pnpm"];

function locate(name) {
  const result = spawnSync(isWindows ? "where" : "which", [name], {
    encoding: "utf8",
    windowsHide: true,
  });
  if (result.error || result.status !== 0) return null;

  const paths = result.stdout
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  if (paths.length === 0) return null;

  if (isWindows) {
    // Prefer something directly executable over extensionless shims.
    const runnable = paths.find((p) => /\.(exe|cmd|bat|com)$/i.test(p));
    if (runnable) return runnable;
  }
  return paths[0];
}

function getVersion(name) {
  // shell is needed on Windows so .cmd/.bat shims (e.g. pnpm.cmd) can run.
  // The command and arguments are fixed strings, so this is safe.
  const result = spawnSync(name, ["--version"], {
    encoding: "utf8",
    shell: isWindows,
    windowsHide: true,
    timeout: 15_000,
  });
  if (result.error || result.status !== 0) return null;

  const output = (result.stdout || result.stderr || "").trim();
  return output.split(/\r?\n/)[0] || null;
}

let missing = 0;

for (const name of tools) {
  const location = locate(name);
  if (!location) {
    console.log(`✗ ${name}: missing`);
    missing++;
    continue;
  }

  const version = getVersion(name);
  console.log(`✓ ${name}`);
  console.log(`    version:  ${version ?? "unknown (failed to run --version)"}`);
  console.log(`    location: ${location}`);
}

if (missing > 0) {
  console.error(`\n${missing} of ${tools.length} tools missing.`);
  process.exitCode = 1;
} else {
  console.log("\nAll tools are installed.");
}
