#!/usr/bin/env node
// daemon.mjs — background server with `start` and `status` commands.
// Uses a Unix domain socket on macOS/Linux and a named pipe on Windows.
import net from "node:net";
import os from "node:os";
import path from "node:path";
import fs from "node:fs";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const IS_WIN = process.platform === "win32";
const SOCKET_PATH = IS_WIN
  ? `\\\\.\\pipe\\daemon-${os.userInfo().username}`
  : path.join(os.tmpdir(), `daemon-${process.getuid()}.sock`);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Sends "status" to the server and resolves with its JSON reply.
function query() {
  return new Promise((resolve, reject) => {
    const sock = net.connect(SOCKET_PATH);
    let data = "";
    sock.setEncoding("utf8");
    sock.setTimeout(2000, () => sock.destroy(new Error("timeout")));
    sock.on("connect", () => sock.write("status\n"));
    sock.on("data", (chunk) => {
      data += chunk;
    });
    sock.on("end", () => {
      try {
        resolve(JSON.parse(data));
      } catch (err) {
        reject(err);
      }
    });
    sock.on("error", reject);
  });
}

async function isRunning() {
  try {
    await query();
    return true;
  } catch {
    return false;
  }
}

function formatUptime(ms) {
  const total = Math.floor(ms / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return `${h}h ${m}m ${s}s`;
}

// Server mode: runs in the detached child process.
function runServer() {
  const startedAt = Date.now();
  let listening = false;

  const server = net.createServer((socket) => {
    let buf = "";
    socket.setEncoding("utf8");
    socket.on("error", () => {});
    socket.on("data", (chunk) => {
      buf += chunk;
      if (!buf.includes("\n")) return;
      const cmd = buf.split("\n")[0].trim();
      if (cmd === "status") {
        socket.end(
          JSON.stringify({
            pid: process.pid,
            uptimeMs: Date.now() - startedAt,
          }) + "\n",
        );
      } else {
        socket.end(JSON.stringify({ error: `unknown command: ${cmd}` }) + "\n");
      }
    });
  });

  server.on("error", (err) => {
    console.error(err.message);
    process.exit(1);
  });

  server.listen(SOCKET_PATH, () => {
    listening = true;
    if (!IS_WIN) fs.chmodSync(SOCKET_PATH, 0o600);
  });

  // Only remove the socket file if this process actually owns it.
  const cleanup = () => {
    if (listening && !IS_WIN) fs.rmSync(SOCKET_PATH, { force: true });
  };
  process.on("exit", cleanup);
  for (const sig of ["SIGINT", "SIGTERM"]) {
    process.on(sig, () => server.close(() => process.exit(0)));
  }
}

async function start() {
  if (await isRunning()) {
    console.log("already running");
    return;
  }
  // Remove a stale socket left by a crashed server.
  if (!IS_WIN) fs.rmSync(SOCKET_PATH, { force: true });

  const child = spawn(process.execPath, [fileURLToPath(import.meta.url), "--serve"], {
    detached: true,
    stdio: "ignore",
    windowsHide: true,
  });
  child.unref();

  for (let i = 0; i < 50; i++) {
    await sleep(100);
    if (await isRunning()) {
      console.log(`started (pid ${child.pid})`);
      return;
    }
  }
  console.error("failed to start daemon");
  process.exitCode = 1;
}

async function status() {
  try {
    const info = await query();
    console.log(`pid: ${info.pid}`);
    console.log(`uptime: ${formatUptime(info.uptimeMs)}`);
  } catch {
    console.log("not running");
    process.exitCode = 1;
  }
}

switch (process.argv[2]) {
  case "start":
    await start();
    break;
  case "status":
    await status();
    break;
  case "--serve":
    runServer();
    break;
  default:
    console.error("usage: node daemon.mjs <start|status>");
    process.exitCode = 2;
}
