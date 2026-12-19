#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import { constants } from "node:os";
import { performance } from "node:perf_hooks";

const [command, ...args] = process.argv.slice(2);

if (!command) {
  console.error("Usage: node time-command.mjs <command> [args...]");
  process.exit(2);
}

const start = performance.now();
const result = spawnSync(command, args, {
  stdio: "ignore",
  shell: false,
});
const elapsed = performance.now() - start;

const exitCode =
  result.status ??
  (result.signal ? 128 + (constants.signals[result.signal] ?? 0) : result.error?.code === "ENOENT" ? 127 : 126);

console.log(`Exit code: ${exitCode}`);
console.log(`Elapsed: ${(elapsed / 1000).toFixed(3)} seconds`);
process.exitCode = exitCode;
