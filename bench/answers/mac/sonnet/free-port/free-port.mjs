#!/usr/bin/env node
// free-port.mjs — stop whatever process is listening on the given TCP port.
// Usage: node free-port.mjs <port> [--force]
//   --force  skip SIGTERM and send SIGKILL immediately
// Works on macOS and Linux (uses lsof, falling back to ss).

import { spawnSync } from "node:child_process";
import { setTimeout as sleep } from "node:timers/promises";

const GRACE_MS = 5000;
const POLL_MS = 100;

function usage(msg) {
  if (msg) console.error(msg);
  console.error("Usage: node free-port.mjs <port> [--force]");
  process.exit(2);
}

const args = process.argv.slice(2);
const force = args.includes("--force");
const positional = args.filter((a) => !a.startsWith("--"));
if (positional.length !== 1) usage();

const port = Number(positional[0]);
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  usage(`Invalid port: ${positional[0]}`);
}

if (process.platform !== "darwin" && process.platform !== "linux") {
  console.error(`Unsupported platform: ${process.platform}`);
  process.exit(2);
}

function run(cmd, cmdArgs) {
  const r = spawnSync(cmd, cmdArgs, { encoding: "utf8" });
  if (r.error) {
    if (r.error.code === "ENOENT") return null; // tool not installed
    throw r.error;
  }
  return r;
}

function findPids(port) {
  // 1) lsof (macOS default, often present on Linux)
  const lsof = run("lsof", ["-nP", `-iTCP:${port}`, "-sTCP:LISTEN", "-t"]);
  if (lsof) {
    // lsof exits 1 with empty output when nothing matches
    return lsof.stdout
      .split("\n")
      .map((s) => s.trim())
      .filter(Boolean)
      .map(Number);
  }

  // 2) ss (iproute2, typical on Linux CI images)
  const ss = run("ss", ["-H", "-ltnp", `sport = :${port}`]);
  if (ss) {
    return [...ss.stdout.matchAll(/pid=(\d+)/g)].map((m) => Number(m[1]));
  }

  console.error("Neither lsof nor ss is available; cannot look up listening processes.");
  process.exit(1);
}

function isAlive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return err.code === "EPERM"; // exists but not ours
  }
}

async function waitForExit(pid, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (!isAlive(pid)) return true;
    await sleep(POLL_MS);
  }
  return !isAlive(pid);
}

function signal(pid, sig) {
  try {
    process.kill(pid, sig);
    return true;
  } catch (err) {
    if (err.code === "ESRCH") return true; // already gone
    if (err.code === "EPERM") {
      console.error(`Permission denied sending ${sig} to PID ${pid} (try sudo).`);
      return false;
    }
    throw err;
  }
}

const pids = [...new Set(findPids(port))].filter((pid) => Number.isInteger(pid) && pid > 0 && pid !== process.pid);

if (pids.length === 0) {
  console.log(`Port ${port} is already free.`);
  process.exit(0);
}

let failed = false;

for (const pid of pids) {
  if (!force) {
    console.log(`Sending SIGTERM to PID ${pid} (port ${port})...`);
    if (!signal(pid, "SIGTERM")) {
      failed = true;
      continue;
    }
    if (await waitForExit(pid, GRACE_MS)) {
      console.log(`PID ${pid} exited.`);
      continue;
    }
    console.log(`PID ${pid} did not exit within ${GRACE_MS}ms.`);
  }

  console.log(`Sending SIGKILL to PID ${pid}...`);
  if (!signal(pid, "SIGKILL") || !(await waitForExit(pid, GRACE_MS))) {
    console.error(`Failed to kill PID ${pid}.`);
    failed = true;
  } else {
    console.log(`PID ${pid} killed.`);
  }
}

// Final check that the port is actually free now.
if (!failed) {
  const remaining = findPids(port).filter((p) => p !== process.pid);
  if (remaining.length > 0) {
    console.error(`Port ${port} is still in use by PID(s): ${remaining.join(", ")}`);
    failed = true;
  } else {
    console.log(`Port ${port} is now free.`);
  }
}

process.exit(failed ? 1 : 0);
