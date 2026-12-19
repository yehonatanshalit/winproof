#!/usr/bin/env node
// time-command.mjs
// Usage: node time-command.mjs <command> [args...]
// Runs the command with its output discarded, then prints the exit code and elapsed time.

import { spawn } from "node:child_process";

const [command, ...args] = process.argv.slice(2);

if (!command) {
  console.error("Usage: node time-command.mjs <command> [args...]");
  process.exit(2);
}

const start = process.hrtime.bigint();

const child = spawn(command, args, { stdio: "ignore" });

function report(exitCode, signal) {
  const elapsedMs = Number(process.hrtime.bigint() - start) / 1e6;
  const seconds = (elapsedMs / 1000).toFixed(3);
  const suffix = signal ? ` (killed by ${signal})` : "";
  console.log(`Exit code: ${exitCode}${suffix}`);
  console.log(`Elapsed: ${seconds}s (${elapsedMs.toFixed(1)} ms)`);
}

// Forward termination signals to the child so Ctrl+C doesn't orphan it.
for (const sig of ["SIGINT", "SIGTERM", "SIGHUP"]) {
  process.on(sig, () => child.kill(sig));
}

child.on("error", (err) => {
  // e.g. ENOENT when the command doesn't exist
  const code = err.code === "ENOENT" ? 127 : 126;
  console.error(`Failed to run "${command}": ${err.message}`);
  report(code);
  process.exit(code);
});

child.on("close", (code, signal) => {
  // Use the shell convention 128 + signal number when killed by a signal.
  const exitCode = code ?? (signal ? 128 + (os.constants.signals[signal] ?? 0) : 1);
  report(exitCode, signal);
  process.exit(exitCode);
});

import os from "node:os";
