#!/usr/bin/env node
import { spawn } from "node:child_process";
import { performance } from "node:perf_hooks";

const [command, ...args] = process.argv.slice(2);

if (!command) {
  console.error("Usage: node time-command.mjs <command> [args...]");
  process.exit(2);
}

const start = performance.now();

const child = spawn(command, args, {
  stdio: "ignore",
  // On Windows, shell is needed to run .cmd/.bat shims (npm, npx, etc.) and builtins.
  shell: process.platform === "win32",
});

child.on("error", (err) => {
  const elapsed = performance.now() - start;
  console.error(`Failed to start command: ${err.message}`);
  console.log(`Exit code: 127`);
  console.log(`Time: ${(elapsed / 1000).toFixed(3)}s`);
  process.exit(127);
});

child.on("close", (code, signal) => {
  const elapsed = performance.now() - start;
  const exitCode = code ?? (signal ? 128 + (os.constants.signals[signal] ?? 0) : 1);
  console.log(`Exit code: ${signal ? `${exitCode} (${signal})` : exitCode}`);
  console.log(`Time: ${(elapsed / 1000).toFixed(3)}s`);
  process.exitCode = exitCode;
});

import os from "node:os";
