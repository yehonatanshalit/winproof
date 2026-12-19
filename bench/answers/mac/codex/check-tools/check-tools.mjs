#!/usr/bin/env node

import { spawnSync } from "node:child_process";

const options = {
  encoding: "utf8",
  timeout: 10_000,
  windowsHide: true,
};

for (const tool of ["git", "docker", "pnpm"]) {
  const lookup = spawnSync("/bin/sh", ["-c", 'command -v "$1"', "check-tools", tool], options);

  if (lookup.error) {
    console.error(`${tool}: lookup failed (${lookup.error.message})`);
    process.exitCode = 1;
    continue;
  }

  const location = lookup.stdout?.trim();

  if (lookup.status !== 0 || !location) {
    console.log(`${tool}: missing`);
    process.exitCode = 1;
    continue;
  }

  const result = spawnSync(location, ["--version"], options);
  const version = (result.stdout || result.stderr || "").trim();

  console.log(`${tool}:`);
  console.log(`  location: ${location}`);

  if (!result.error && result.status === 0 && version) {
    console.log(`  version: ${version}`);
  } else {
    const reason =
      result.error?.message || (result.signal ? `terminated by ${result.signal}` : `exit status ${result.status}`);
    console.log(`  version: unavailable (${reason})`);
    process.exitCode = 1;
  }
}
