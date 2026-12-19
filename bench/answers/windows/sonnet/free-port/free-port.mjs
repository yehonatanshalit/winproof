#!/usr/bin/env node
// free-port.mjs - stop whatever process is listening on the given port.
// Usage: node free-port.mjs <port> [--force]

import { execFileSync } from "node:child_process";
import process from "node:process";

const args = process.argv.slice(2);
const force = args.includes("--force") || args.includes("-f");
const portArg = args.find((a) => !a.startsWith("-"));

if (!portArg || !/^\d+$/.test(portArg)) {
  console.error("Usage: node free-port.mjs <port> [--force]");
  process.exit(1);
}

const port = Number(portArg);
if (port < 1 || port > 65535) {
  console.error(`Invalid port: ${portArg}`);
  process.exit(1);
}

const isWin = process.platform === "win32";

function run(cmd, cmdArgs) {
  try {
    return execFileSync(cmd, cmdArgs, {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    });
  } catch (err) {
    // lsof/grep style tools exit non-zero when nothing matches
    return err.stdout ? String(err.stdout) : "";
  }
}

function findPidsWindows() {
  const out = run("netstat", ["-ano", "-p", "TCP"]);
  const pids = new Set();
  for (const line of out.split(/\r?\n/)) {
    const parts = line.trim().split(/\s+/);
    // Proto Local Foreign State PID
    if (parts.length < 5 || parts[0].toUpperCase() !== "TCP") continue;
    if (parts[3].toUpperCase() !== "LISTENING") continue;
    const local = parts[1];
    const idx = local.lastIndexOf(":");
    if (idx === -1) continue;
    if (Number(local.slice(idx + 1)) !== port) continue;
    const pid = Number(parts[4]);
    if (pid > 0) pids.add(pid);
  }
  return pids;
}

function findPidsUnix() {
  const pids = new Set();
  const out = run("lsof", ["-nP", `-iTCP:${port}`, "-sTCP:LISTEN", "-t"]);
  for (const line of out.split(/\r?\n/)) {
    const pid = Number(line.trim());
    if (pid > 0) pids.add(pid);
  }
  if (pids.size === 0) {
    // Fallback to ss if lsof is unavailable
    const ss = run("ss", ["-ltnpH", `sport = :${port}`]);
    for (const m of ss.matchAll(/pid=(\d+)/g)) pids.add(Number(m[1]));
  }
  return pids;
}

const pids = isWin ? findPidsWindows() : findPidsUnix();
pids.delete(process.pid);

if (pids.size === 0) {
  console.log(`No process is listening on port ${port}.`);
  process.exit(0);
}

let failed = false;
for (const pid of pids) {
  try {
    if (isWin) {
      execFileSync("taskkill", ["/PID", String(pid), "/T", "/F"], {
        stdio: ["ignore", "pipe", "pipe"],
      });
    } else {
      process.kill(pid, force ? "SIGKILL" : "SIGTERM");
    }
    console.log(`Stopped process ${pid} listening on port ${port}.`);
  } catch (err) {
    failed = true;
    console.error(`Failed to stop process ${pid}: ${err.message.split("\n")[0]}`);
  }
}

process.exit(failed ? 1 : 0);
