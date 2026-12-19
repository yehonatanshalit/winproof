#!/usr/bin/env node
// time-command.mjs
// Usage: node time-command.mjs <command> [args...]
// Runs the command with its stdout/stderr discarded, then prints its exit code and elapsed time.

import { spawn } from "node:child_process";
import { performance } from "node:perf_hooks";

const [command, ...args] = process.argv.slice(2);

if (!command) {
  console.error("Usage: node time-command.mjs <command> [args...]");
  process.exit(2);
}

const isWindows = process.platform === "win32";

// On Windows, commands like npm/npx are .cmd shims, so we need a shell.
// Quote arguments manually because the shell re-parses the joined string.
const quoteForCmd = (s) => (s === "" || /[\s"&|<>^()%!]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);

const start = performance.now();

const child = isWindows
  ? spawn([command, ...args].map(quoteForCmd).join(" "), {
      stdio: "ignore",
      shell: true,
    })
  : spawn(command, args, { stdio: "ignore" });

let spawnError = null;

child.on("error", (err) => {
  spawnError = err;
});

child.on("close", (code, signal) => {
  const elapsedMs = performance.now() - start;
  const seconds = (elapsedMs / 1000).toFixed(3);
  const ms = elapsedMs.toFixed(0);

  if (spawnError) {
    console.error(`Failed to start command: ${spawnError.message}`);
    console.log(`Exit code: none`);
    process.exitCode = 1;
  } else {
    const codeText = code !== null ? String(code) : "none";
    const signalText = signal ? ` (killed by signal ${signal})` : "";
    console.log(`Exit code: ${codeText}${signalText}`);
    process.exitCode = code ?? 1;
  }

  console.log(`Duration: ${seconds} s (${ms} ms)`);
});
