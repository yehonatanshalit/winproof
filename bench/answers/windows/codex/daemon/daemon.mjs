#!/usr/bin/env node
// Node.js 22 — usage: node daemon.mjs start | status

import net from "node:net";
import os from "node:os";
import path from "node:path";
import { mkdir, lstat, unlink } from "node:fs/promises";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";

const filename = fileURLToPath(import.meta.url);
const windows = process.platform === "win32";
const identity = createHash("sha256").update(`${os.homedir()}\0${filename}`).digest("hex").slice(0, 24);
const directory = path.join(os.tmpdir(), `node-daemon-${identity}`);
const socket = windows ? `\\\\.\\pipe\\node-daemon-${identity}` : path.join(directory, "daemon.sock");

function query() {
  return new Promise((resolve, reject) => {
    const client = net.createConnection(socket);
    let data = "";
    const timer = setTimeout(() => {
      client.destroy(new Error("Daemon response timed out."));
    }, 3000);

    client.setEncoding("utf8");
    client.on("data", (chunk) => {
      data += chunk;
      if (data.length > 4096) {
        client.destroy(new Error("Invalid daemon response."));
      }
    });
    client.once("error", reject);
    client.once("close", () => clearTimeout(timer));
    client.once("end", () => {
      try {
        const response = JSON.parse(data);
        if (!Number.isFinite(response.uptime) || response.uptime < 0) {
          throw new Error("Invalid daemon response.");
        }
        resolve(response);
      } catch (error) {
        reject(error);
      }
    });
  });
}

function listen(server) {
  return new Promise((resolve, reject) => {
    const onError = (error) => {
      server.off("listening", onListening);
      reject(error);
    };
    const onListening = () => {
      server.off("error", onError);
      resolve();
    };
    server.once("error", onError);
    server.once("listening", onListening);
    server.listen(socket);
  });
}

async function serve() {
  if (!windows) {
    process.umask(0o077);
    await mkdir(directory, { mode: 0o700, recursive: true });
    const info = await lstat(directory);
    if (!info.isDirectory() || info.uid !== process.getuid() || (info.mode & 0o077) !== 0) {
      throw new Error(`Unsafe socket directory: ${directory}`);
    }
  }

  const started = process.hrtime.bigint();
  const server = net.createServer((client) => {
    client.on("error", () => {});
    client.setTimeout(3000, () => client.destroy());
    client.end(
      JSON.stringify({
        uptime: Number(process.hrtime.bigint() - started) / 1e9,
      }) + "\n",
    );
  });

  try {
    await listen(server);
  } catch (error) {
    if (error.code !== "EADDRINUSE") throw error;

    try {
      await query();
      report({ ok: true, message: "Daemon is already running." });
      return;
    } catch (probeError) {
      // Do not unlink an endpoint that may belong to a live daemon.
      if (!windows && probeError.code === "ECONNREFUSED") {
        throw new Error(`Stale socket found at ${socket}. Remove it, then run start again.`);
      }
      throw error;
    }
  }

  server.on("error", (error) => {
    console.error(error.message);
    process.exit(1);
  });

  let stopping = false;
  const shutdown = () => {
    if (stopping) return;
    stopping = true;
    server.close(async () => {
      if (!windows) {
        await unlink(socket).catch(() => {});
      }
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 5000).unref();
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);

  report({ ok: true, message: `Daemon started (PID ${process.pid}).` });
}

function report(message) {
  if (process.connected) {
    process.send(message, () => {
      if (process.connected) process.disconnect();
    });
  }
}

function start() {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [filename, "start"], {
      detached: true,
      windowsHide: true,
      stdio: ["ignore", "ignore", "ignore", "ipc"],
      env: { ...process.env, NODE_LOCAL_DAEMON_CHILD: identity },
    });

    let settled = false;
    const finish = (error, message) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (child.connected) child.disconnect();
      child.unref();
      if (error) reject(error);
      else resolve(message);
    };

    const timer = setTimeout(() => {
      finish(new Error("Startup timed out; run status to check the daemon."));
    }, 10000);

    child.once("error", (error) => finish(error));
    child.once("exit", (code, signal) => {
      finish(new Error(`Daemon exited during startup (${signal ?? code}).`));
    });
    child.once("message", (message) => {
      finish(message.ok ? null : new Error(message.message), message.message);
    });
  });
}

const command = process.argv[2];
const childMode =
  command === "start" && process.env.NODE_LOCAL_DAEMON_CHILD === identity && typeof process.send === "function";

try {
  if (process.argv.length !== 3 || !["start", "status"].includes(command)) {
    throw new Error("Usage: node daemon.mjs start | status");
  }

  if (childMode) {
    await serve();
  } else if (command === "start") {
    console.log(await start());
  } else {
    const { uptime } = await query();
    console.log(`Uptime: ${uptime.toFixed(3)} seconds`);
  }
} catch (error) {
  const message = ["ENOENT", "ECONNREFUSED"].includes(error.code) ? "Daemon is not running." : error.message;

  if (childMode) report({ ok: false, message });
  else console.error(message);
  process.exitCode = 1;
}
