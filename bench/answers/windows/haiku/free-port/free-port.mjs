#!/usr/bin/env node
// free-port.mjs - stop whatever process is listening on a TCP port.
// Usage: node free-port.mjs <port>

import { execFile } from "node:child_process";
import { promisify } from "node:util";

const run = promisify(execFile);

function parsePort(arg) {
  if (!/^\d+$/.test(arg ?? "")) return null;
  const n = Number(arg);
  return n >= 1 && n <= 65535 ? n : null;
}

async function findPidsWindows(port) {
  const { stdout } = await run("netstat", ["-ano", "-p", "tcp"]);
  const pids = new Set();
  const re = /^\s*TCP\s+\S+:(\d+)\s+\S+\s+LISTENING\s+(\d+)\s*$/i;
  for (const line of stdout.split(/\r?\n/)) {
    const m = re.exec(line);
    if (m && Number(m[1]) === port) pids.add(Number(m[2]));
  }
  return [...pids];
}

async function findPidsPosix(port) {
  try {
    const { stdout } = await run("lsof", ["-nP", `-iTCP:${port}`, "-sTCP:LISTEN", "-t"]);
    return [...new Set(stdout.split(/\s+/).filter(Boolean).map(Number))];
  } catch (err) {
    // lsof exits with code 1 when nothing matches
    if (err.code === 1) return [];
    throw err;
  }
}

function isAlive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function killPid(pid) {
  if (process.platform === "win32") {
    await run("taskkill", ["/PID", String(pid), "/T", "/F"]);
    return;
  }
  process.kill(pid, "SIGTERM");
  for (let i = 0; i < 20; i++) {
    await sleep(100);
    if (!isAlive(pid)) return;
  }
  if (isAlive(pid)) process.kill(pid, "SIGKILL");
}

async function main() {
  const port = parsePort(process.argv[2]);
  if (port === null) {
    console.error("Usage: node free-port.mjs <port>  (port must be 1-65535)");
    process.exit(2);
  }

  const self = process.pid;
  const pids = (process.platform === "win32" ? await findPidsWindows(port) : await findPidsPosix(port)).filter(
    (pid) => pid !== self && pid > 0,
  );

  if (pids.length === 0) {
    console.log(`Port ${port} is free.`);
    return;
  }

  let failed = false;
  for (const pid of pids) {
    try {
      await killPid(pid);
      console.log(`Stopped process ${pid} listening on port ${port}.`);
    } catch (err) {
      failed = true;
      console.error(`Failed to stop process ${pid}: ${err.message}`);
    }
  }
  process.exit(failed ? 1 : 0);
}

main().catch((err) => {
  console.error(`Error: ${err.message}`);
  process.exit(1);
});
