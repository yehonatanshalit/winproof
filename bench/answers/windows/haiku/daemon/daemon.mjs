#!/usr/bin/env node
import net from "node:net";
import os from "node:os";
import path from "node:path";
import fs from "node:fs";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const SCRIPT = fileURLToPath(import.meta.url);
const IS_WIN = process.platform === "win32";
// Windows named pipe, or a Unix domain socket file on POSIX systems.
const SOCKET_PATH = IS_WIN ? "\\\\.\\pipe\\daemon-mjs" : path.join(os.tmpdir(), "daemon-mjs.sock");
const IS_CHILD = process.env.DAEMON_MJS_CHILD === "1";
const TIMEOUT_MS = 3000;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function formatDuration(totalSeconds) {
  const s = Math.floor(totalSeconds);
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const parts = [];
  if (d) parts.push(`${d}d`);
  if (h || parts.length) parts.push(`${h}h`);
  if (m || parts.length) parts.push(`${m}m`);
  parts.push(`${sec}s`);
  return parts.join(" ");
}

// Send one newline-terminated JSON request to the daemon and resolve with its reply.
function query(request) {
  return new Promise((resolve, reject) => {
    const socket = net.createConnection(SOCKET_PATH);
    let buf = "";
    let settled = false;

    const finish = (err, value) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      if (err) reject(err);
      else resolve(value);
    };

    socket.setTimeout(TIMEOUT_MS, () => {
      const err = new Error("timed out");
      err.code = "ETIMEDOUT";
      finish(err);
    });
    socket.on("connect", () => socket.write(JSON.stringify(request) + "\n"));
    socket.on("data", (chunk) => {
      buf += chunk.toString("utf8");
      const nl = buf.indexOf("\n");
      if (nl === -1) return;
      try {
        finish(null, JSON.parse(buf.slice(0, nl)));
      } catch (e) {
        finish(e);
      }
    });
    socket.on("error", finish);
    socket.on("end", () => finish(new Error("connection closed without reply")));
  });
}

async function cmdStart() {
  try {
    await query({ cmd: "status" });
    console.error("daemon is already running");
    process.exitCode = 1;
    return;
  } catch {
    // Not running; continue.
  }

  const child = spawn(process.execPath, [SCRIPT], {
    detached: true,
    stdio: "ignore",
    windowsHide: true,
    env: { ...process.env, DAEMON_MJS_CHILD: "1" },
  });
  child.unref();

  // Wait until the background server is accepting connections.
  const deadline = Date.now() + TIMEOUT_MS;
  while (Date.now() < deadline) {
    await sleep(100);
    try {
      await query({ cmd: "status" });
      console.log(`daemon started (pid ${child.pid})`);
      return;
    } catch {
      // Not ready yet.
    }
  }
  console.error("daemon failed to start");
  process.exitCode = 1;
}

async function cmdStatus() {
  try {
    const reply = await query({ cmd: "status" });
    if (!reply.ok) throw new Error(reply.error || "request failed");
    console.log(
      `running (pid ${reply.pid}), uptime: ${formatDuration(reply.uptimeSeconds)}, ` + `started ${reply.startedAt}`,
    );
  } catch (err) {
    if (err.code === "ENOENT" || err.code === "ECONNREFUSED") {
      console.log("not running");
    } else {
      console.error(`status failed: ${err.message}`);
    }
    process.exitCode = 1;
  }
}

function runServer() {
  const startedAt = Date.now();

  // Remove a stale socket file left by a previous crash (POSIX only).
  if (!IS_WIN) {
    try {
      fs.unlinkSync(SOCKET_PATH);
    } catch {
      /* none */
    }
  }

  const server = net.createServer((socket) => {
    socket.setEncoding("utf8");
    socket.on("error", () => {});

    let buf = "";
    socket.on("data", (chunk) => {
      buf += chunk;
      const nl = buf.indexOf("\n");
      if (nl === -1) return;

      let reply;
      try {
        const req = JSON.parse(buf.slice(0, nl));
        if (req.cmd === "status") {
          reply = {
            ok: true,
            pid: process.pid,
            startedAt: new Date(startedAt).toISOString(),
            uptimeSeconds: (Date.now() - startedAt) / 1000,
          };
        } else {
          reply = { ok: false, error: `unknown command: ${req.cmd}` };
        }
      } catch {
        reply = { ok: false, error: "malformed request" };
      }
      socket.end(JSON.stringify(reply) + "\n");
    });
  });

  server.on("error", () => process.exit(1));

  const shutdown = () => {
    server.close(() => {
      if (!IS_WIN) {
        try {
          fs.unlinkSync(SOCKET_PATH);
        } catch {
          /* already gone */
        }
      }
      process.exit(0);
    });
    // Safety net in case open connections keep the server from closing.
    setTimeout(() => process.exit(0), 1000).unref();
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);

  server.listen(SOCKET_PATH);
}

if (IS_CHILD) {
  runServer();
} else {
  switch (process.argv[2]) {
    case "start":
      await cmdStart();
      break;
    case "status":
      await cmdStatus();
      break;
    default:
      console.error("usage: node daemon.mjs <start|status>");
      process.exitCode = 1;
  }
}
