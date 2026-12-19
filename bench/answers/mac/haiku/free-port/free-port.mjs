#!/usr/bin/env node
// free-port.mjs - stop whatever process is listening on a TCP port.
// Usage: node free-port.mjs <port>
// Works on macOS and Linux. Uses lsof when available, otherwise ss.

import { execFileSync } from "node:child_process";
import process from "node:process";

const arg = process.argv[2];
const port = Number(arg);

if (!arg || !Number.isInteger(port) || port < 1 || port > 65535) {
  console.error("Usage: node free-port.mjs <port>");
  process.exit(1);
}

// Runs a command without a shell. Returns stdout, '' on a non-zero exit
// (for example, lsof exits 1 when nothing matches), or null if the tool is missing.
function run(cmd, args) {
  try {
    return execFileSync(cmd, args, {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    });
  } catch (err) {
    if (err.code === "ENOENT") return null;
    return typeof err.stdout === "string" ? err.stdout : "";
  }
}

function findPidsWithLsof() {
  const out = run("lsof", ["-nP", `-iTCP:${port}`, "-sTCP:LISTEN", "-t"]);
  if (out === null) return null;
  return out.split(/\s+/).filter(Boolean).map(Number);
}

function findPidsWithSs() {
  const out = run("ss", ["-H", "-ltnp", `sport = :${port}`]);
  if (out === null) return null;
  const pids = new Set();
  for (const m of out.matchAll(/pid=(\d+)/g)) pids.add(Number(m[1]));
  return [...pids];
}

function isAlive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return err.code === "EPERM";
  }
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function main() {
  let pids = findPidsWithLsof() ?? findPidsWithSs();
  if (pids === null) {
    console.error("Neither lsof nor ss is available on this system.");
    process.exit(1);
  }

  // Deduplicate, keep valid PIDs, and never kill this script itself.
  pids = [...new Set(pids)].filter((pid) => Number.isInteger(pid) && pid > 0 && pid !== process.pid);

  if (pids.length === 0) {
    console.log(`Nothing is listening on port ${port}.`);
    return;
  }

  for (const pid of pids) {
    try {
      process.kill(pid, "SIGTERM");
      console.log(`Sent SIGTERM to PID ${pid} (port ${port}).`);
    } catch (err) {
      console.error(`Could not signal PID ${pid}: ${err.code ?? err.message}`);
    }
  }

  // Give processes a moment to exit gracefully, then force-kill stragglers.
  await sleep(1000);

  for (const pid of pids) {
    if (isAlive(pid)) {
      try {
        process.kill(pid, "SIGKILL");
        console.log(`PID ${pid} did not exit; sent SIGKILL.`);
      } catch (err) {
        console.error(`Could not force-kill PID ${pid}: ${err.code ?? err.message}`);
      }
    }
  }

  console.log(`Port ${port} should now be free.`);
}

main();
