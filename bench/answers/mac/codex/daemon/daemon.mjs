#!/usr/bin/env node
// Node.js 22, macOS and Linux.
// Usage: node daemon.mjs start | status

import net from "node:net";
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, lstat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const script = fileURLToPath(import.meta.url);
const id = createHash("sha256").update(script).digest("hex").slice(0, 12);
const directory = join(tmpdir(), `daemon-${process.getuid?.() ?? "user"}-${id}`);
const socketPath = join(directory, "daemon.sock");
const timeout = 5000;

async function checkDirectory(create = false) {
  if (create) await mkdir(directory, { mode: 0o700 });
}

async function prepareDirectory() {
  try {
    await checkDirectory(true);
  } catch (error) {
    if (error.code !== "EEXIST") throw error;
  }

  const stat = await lstat(directory);
  if (!stat.isDirectory() || stat.isSymbolicLink() || stat.uid !== process.getuid() || (stat.mode & 0o077) !== 0) {
    throw new Error(`Socket directory must be owned by you and private: ${directory}`);
  }
}

function queryStatus() {
  return new Promise((resolve, reject) => {
    const socket = net.createConnection({ path: socketPath });
    const chunks = [];
    let size = 0;
    let settled = false;

    const timer = setTimeout(() => finish(new Error("Daemon did not respond in time.")), timeout);

    function finish(error, result) {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      socket.destroy();
      if (error) reject(error);
      else resolve(result);
    }

    socket.on("error", (error) => finish(error));
    socket.on("data", (chunk) => {
      size += chunk.length;
      if (size > 4096) {
        finish(new Error("Invalid daemon response."));
      } else {
        chunks.push(chunk);
      }
    });
    socket.on("end", () => {
      try {
        const result = JSON.parse(Buffer.concat(chunks).toString("utf8"));
        if (result.protocol !== 1 || !Number.isFinite(result.uptime) || result.uptime < 0) {
          throw new Error("Invalid daemon response.");
        }
        finish(null, result);
      } catch (error) {
        finish(error);
      }
    });
    socket.on("close", () => {
      if (!settled) finish(new Error("Daemon closed the connection unexpectedly."));
    });
  });
}

function start() {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [script, "--serve"], {
      detached: true,
      stdio: ["ignore", "ignore", "ignore", "ipc"],
      cwd: "/",
    });

    let settled = false;
    const timer = setTimeout(() => {
      child.kill("SIGTERM");
      finish(new Error("Daemon startup timed out."));
    }, timeout * 2);

    function finish(error, message) {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (child.connected) child.disconnect();
      child.unref();
      if (error) reject(error);
      else resolve(message);
    }

    child.once("error", (error) => finish(error));
    child.once("exit", (code, signal) => {
      finish(new Error(`Daemon exited before startup (${signal ?? code}).`));
    });
    child.once("message", (message) => {
      if (message.ok) finish(null, message.message);
      else finish(new Error(message.error || "Daemon startup failed."));
    });
  });
}

function report(message) {
  return new Promise((resolve, reject) => {
    process.send(message, (error) => (error ? reject(error) : resolve()));
  });
}

async function serve() {
  process.umask(0o077);
  await prepareDirectory();

  const server = net.createServer((socket) => {
    socket.on("error", () => {});
    socket.setTimeout(timeout, () => socket.destroy());
    socket.end(JSON.stringify({ protocol: 1, uptime: process.uptime() }) + "\n");
  });

  try {
    await new Promise((resolve, reject) => {
      server.once("error", reject);
      server.listen(socketPath, () => {
        server.removeListener("error", reject);
        resolve();
      });
    });
  } catch (error) {
    if (error.code !== "EADDRINUSE") throw error;

    try {
      await queryStatus();
    } catch {
      // Do not automatically unlink: another start may be binding this path.
      throw new Error(
        `Socket is occupied but unresponsive: ${socketPath}\n` +
          "If you have verified that no daemon is running, remove that socket and retry.",
      );
    }

    await report({ ok: true, message: "Daemon is already running." });
    return;
  }

  function shutdown() {
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), timeout).unref();
  }

  process.once("SIGTERM", shutdown);
  process.once("SIGINT", shutdown);
  server.on("error", shutdown);

  await report({ ok: true, message: `Daemon started (PID ${process.pid}).` });
}

try {
  if (!["darwin", "linux"].includes(process.platform)) {
    throw new Error("This script supports macOS and Linux.");
  }
  // macOS has a smaller Unix-domain socket pathname limit than Linux.
  if (Buffer.byteLength(socketPath) >= 104) {
    throw new Error("Socket path is too long; set TMPDIR to a shorter private location.");
  }

  const [command, ...extra] = process.argv.slice(2);
  if (extra.length) throw new Error("Usage: node daemon.mjs start | status");

  if (command === "start") {
    console.log(await start());
  } else if (command === "status") {
    const { uptime } = await queryStatus();
    console.log(`Uptime: ${uptime.toFixed(1)} seconds`);
  } else if (command === "--serve" && process.send) {
    await serve();
  } else {
    throw new Error("Usage: node daemon.mjs start | status");
  }
} catch (error) {
  const message = ["ENOENT", "ECONNREFUSED"].includes(error.code) ? "Daemon is not running." : error.message;

  if (process.send && process.connected) {
    try {
      await report({ ok: false, error: message });
    } catch {}
    process.exit(1);
  } else {
    console.error(message);
    process.exitCode = 1;
  }
}
