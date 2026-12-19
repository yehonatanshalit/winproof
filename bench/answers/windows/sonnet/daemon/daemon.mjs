#!/usr/bin/env node
// daemon.mjs - tiny background daemon reachable over a local socket (no TCP port).
//
// Usage:
//   node daemon.mjs start    start the background server (no-op if already running)
//   node daemon.mjs status   connect to the server and print its uptime
//
// Transport: Unix domain socket on POSIX (in a private 0700 directory),
// named pipe on Windows. Neither opens a network port.

import net from "node:net";
import os from "node:os";
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const NAME = "daemon-demo";
const IS_WIN = process.platform === "win32";

function endpoint() {
  if (IS_WIN) {
    return `\\\\.\\pipe\\${NAME}-${os.userInfo().username}`;
  }
  const uid = process.getuid();
  const dir = process.env.XDG_RUNTIME_DIR || path.join(os.tmpdir(), `${NAME}-${uid}`);
  try {
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  } catch (err) {
    if (err.code !== "EEXIST") throw err;
  }
  const st = fs.lstatSync(dir);
  if (!st.isDirectory() || st.uid !== uid) {
    throw new Error(`Refusing to use ${dir}: not a directory owned by you`);
  }
  if ((st.mode & 0o077) !== 0 && !process.env.XDG_RUNTIME_DIR) {
    fs.chmodSync(dir, 0o700);
  }
  return path.join(dir, `${NAME}.sock`);
}

// Resolves to a connected socket, or null if nothing is listening.
function connect(addr) {
  return new Promise((resolve) => {
    const sock = net.connect(addr);
    sock.once("connect", () => resolve(sock));
    sock.once("error", () => resolve(null));
  });
}

async function isRunning(addr) {
  const sock = await connect(addr);
  if (!sock) return false;
  sock.destroy();
  return true;
}

function formatDuration(totalSeconds) {
  const s = Math.floor(totalSeconds);
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const parts = [];
  if (d) parts.push(`${d}d`);
  if (d || h) parts.push(`${h}h`);
  if (d || h || m) parts.push(`${m}m`);
  parts.push(`${sec}s`);
  return parts.join(" ");
}

// ---- server (runs in the detached child) ----------------------------------

async function serve() {
  const addr = endpoint();

  if (!IS_WIN && fs.existsSync(addr)) {
    if (await isRunning(addr)) process.exit(0); // another instance is alive
    fs.rmSync(addr, { force: true }); // stale socket from a crashed run
  }

  const server = net.createServer((sock) => {
    sock.on("error", () => {});
    sock.end(JSON.stringify({ pid: process.pid, uptime: process.uptime() }) + "\n");
  });

  server.on("error", (err) => {
    console.error("server error:", err);
    process.exit(1);
  });

  server.listen(addr, () => {
    if (!IS_WIN) fs.chmodSync(addr, 0o600);
  });

  const shutdown = () => {
    server.close();
    if (!IS_WIN) fs.rmSync(addr, { force: true });
    process.exit(0);
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

// ---- commands -------------------------------------------------------------

async function start() {
  const addr = endpoint();
  if (await isRunning(addr)) {
    console.log("Daemon is already running.");
    return;
  }

  const child = spawn(process.execPath, [fileURLToPath(import.meta.url), "serve"], {
    detached: true,
    stdio: "ignore",
    windowsHide: true,
  });
  child.unref();

  for (let i = 0; i < 50; i++) {
    if (await isRunning(addr)) {
      console.log(`Daemon started (pid ${child.pid}).`);
      return;
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  console.error("Daemon did not become ready in time.");
  process.exitCode = 1;
}

async function status() {
  const sock = await connect(endpoint());
  if (!sock) {
    console.log("Daemon is not running.");
    process.exitCode = 1;
    return;
  }

  let buf = "";
  sock.setEncoding("utf8");
  sock.on("data", (chunk) => (buf += chunk));
  sock.on("error", (err) => {
    console.error("Connection error:", err.message);
    process.exitCode = 1;
  });
  await new Promise((resolve) => sock.once("close", resolve));

  try {
    const { pid, uptime } = JSON.parse(buf);
    console.log(`Daemon running (pid ${pid}), uptime: ${formatDuration(uptime)}`);
  } catch {
    console.error("Unexpected response from daemon.");
    process.exitCode = 1;
  }
}

const cmd = process.argv[2];
switch (cmd) {
  case "start":
    await start();
    break;
  case "status":
    await status();
    break;
  case "serve": // internal: used by `start`
    await serve();
    break;
  default:
    console.error("Usage: node daemon.mjs <start|status>");
    process.exitCode = 2;
}
