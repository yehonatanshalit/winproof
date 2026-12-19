#!/usr/bin/env node
import { spawn, spawnSync } from "node:child_process";

const isWin = process.platform === "win32";

const tasks = [
  { name: "api", script: "api" },
  { name: "web", script: "web" },
];

const children = new Map();
let shuttingDown = false;
let exitCode = 0;

function prefixLines(stream, name, out) {
  let pending = "";
  stream.setEncoding("utf8");
  stream.on("data", (chunk) => {
    pending += chunk;
    const lines = pending.split("\n");
    pending = lines.pop();
    for (const line of lines) {
      out.write(`[${name}] ${line.replace(/\r$/, "")}\n`);
    }
  });
  stream.on("end", () => {
    if (pending) out.write(`[${name}] ${pending.replace(/\r$/, "")}\n`);
    pending = "";
  });
}

function killTree(child, signal) {
  if (!child.pid) return;
  if (isWin) {
    // shell: true on Windows means npm runs under cmd.exe; kill the whole tree.
    spawnSync("taskkill", ["/pid", String(child.pid), "/T", "/F"], { stdio: "ignore" });
  } else {
    try {
      // Children are detached into their own process group on POSIX.
      process.kill(-child.pid, signal);
    } catch {
      // Group already gone.
    }
  }
}

function shutdown(code) {
  if (shuttingDown) return;
  shuttingDown = true;
  exitCode = code;

  for (const child of children.values()) killTree(child, "SIGTERM");

  if (children.size === 0) {
    process.exit(exitCode);
  }

  // Force-kill anything that ignored SIGTERM.
  setTimeout(() => {
    for (const child of children.values()) killTree(child, "SIGKILL");
    process.exit(exitCode);
  }, 5000).unref();
}

function onChildGone(name, reason, code) {
  children.delete(name);
  if (!shuttingDown) {
    process.stderr.write(`[dev] ${name} ${reason}; stopping the others.\n`);
    shutdown(code || 1);
  } else if (children.size === 0) {
    process.exit(exitCode);
  }
}

for (const { name, script } of tasks) {
  const child = spawn("npm", ["run", script], {
    cwd: process.cwd(),
    env: process.env,
    shell: isWin,
    detached: !isWin,
    stdio: ["ignore", "pipe", "pipe"],
  });

  children.set(name, child);
  prefixLines(child.stdout, name, process.stdout);
  prefixLines(child.stderr, name, process.stderr);

  child.on("error", (err) => {
    process.stderr.write(`[dev] failed to start ${name}: ${err.message}\n`);
    onChildGone(name, "failed to start", 1);
  });

  child.on("close", (code, signal) => {
    if (!children.has(name)) return; // already handled by the error path
    onChildGone(name, signal ? `exited (${signal})` : `exited (code ${code})`, code);
  });
}

process.on("SIGINT", () => shutdown(130));
process.on("SIGTERM", () => shutdown(143));
