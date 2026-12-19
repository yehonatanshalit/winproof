#!/usr/bin/env node
import { spawn } from "node:child_process";

const [command, ...args] = process.argv.slice(2);

if (!command) {
  console.error("Usage: node time-command.mjs <command> [args...]");
  process.exit(2);
}

const start = performance.now();
const child = spawn(command, args, { stdio: "ignore" });

let reported = false;

function report(exitCode, note = "") {
  if (reported) return;
  reported = true;
  const seconds = (performance.now() - start) / 1000;
  console.log(`exit code: ${exitCode}${note}`);
  console.log(`time: ${seconds.toFixed(3)}s`);
}

child.on("error", (err) => {
  console.error(`Failed to start "${command}": ${err.message}`);
  report(127);
  process.exitCode = 127;
});

child.on("close", (code, signal) => {
  if (code !== null) {
    report(code);
    process.exitCode = code;
  } else {
    report("none", ` (killed by signal ${signal})`);
    process.exitCode = 1;
  }
});
