#!/usr/bin/env node
// watch-tests.mjs
// Watches `src` and `test` and runs `vitest run` once per change.
// If a run is still in progress when a change arrives, it is stopped
// (whole process tree) and a fresh run is started.

import { spawn } from "node:child_process";
import { existsSync, readFileSync, watch } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

const root = process.cwd();
const WATCH_DIRS = ["src", "test"];
const DEBOUNCE_MS = 50; // coalesces the duplicate events a single save often emits
const isWin = process.platform === "win32";

// ---------------------------------------------------------------- vitest command
function resolveVitestCommand() {
  try {
    const require = createRequire(path.join(root, "package.json"));
    const pkgPath = require.resolve("vitest/package.json");
    const pkg = JSON.parse(readFileSync(pkgPath, "utf8"));
    const bin = typeof pkg.bin === "string" ? pkg.bin : pkg.bin?.vitest;
    if (bin) {
      return {
        cmd: process.execPath,
        args: [path.resolve(path.dirname(pkgPath), bin), "run", ...process.argv.slice(2)],
        shell: false,
      };
    }
  } catch {
    // fall through to npx
  }
  return {
    cmd: "npx",
    args: ["vitest", "run", ...process.argv.slice(2)],
    shell: isWin, // npx is a .cmd shim on Windows
  };
}

const vitest = resolveVitestCommand();

// ---------------------------------------------------------------- run management
let current = null; // running child process, if any
let rerunWhenDone = false; // a change arrived while the current run was being stopped
let shuttingDown = false;

function killTree(child) {
  if (!child.pid) return;
  try {
    if (isWin) {
      spawn("taskkill", ["/pid", String(child.pid), "/T", "/F"], {
        stdio: "ignore",
        windowsHide: true,
      });
    } else {
      process.kill(-child.pid, "SIGTERM"); // whole process group
    }
  } catch {
    try {
      child.kill("SIGTERM");
    } catch {
      /* already gone */
    }
  }
}

function startRun(reason) {
  const stamp = new Date().toLocaleTimeString();
  console.log(`\n[watch-tests] ${stamp} - ${reason}; running vitest...\n`);

  const child = spawn(vitest.cmd, vitest.args, {
    cwd: root,
    stdio: "inherit",
    shell: vitest.shell,
    detached: !isWin, // own process group on POSIX so we can kill the tree
    windowsHide: true,
  });
  current = child;
  child.cancelled = false;

  child.once("error", (err) => {
    console.error(`[watch-tests] failed to start vitest: ${err.message}`);
  });

  child.once("exit", (code, signal) => {
    if (current === child) current = null;

    if (child.cancelled) {
      console.log("[watch-tests] previous run stopped.");
    } else if (code === 0) {
      console.log("\n[watch-tests] run passed. Waiting for changes...");
    } else {
      console.log(`\n[watch-tests] run failed (${signal ?? `exit code ${code}`}). Waiting for changes...`);
    }

    if (rerunWhenDone && !shuttingDown) {
      rerunWhenDone = false;
      startRun(pendingReason);
    }
  });
}

let pendingReason = "";

function onChange(reason) {
  if (shuttingDown) return;
  pendingReason = reason;
  if (current) {
    // Stop the in-flight run; its exit handler starts the new one,
    // so two runs never overlap.
    rerunWhenDone = true;
    if (!current.cancelled) {
      current.cancelled = true;
      killTree(current);
    }
  } else {
    startRun(reason);
  }
}

// ---------------------------------------------------------------- watching
let timer = null;
let lastReason = "";

function schedule(reason) {
  lastReason = reason;
  clearTimeout(timer);
  timer = setTimeout(() => onChange(lastReason), DEBOUNCE_MS);
}

const watchers = [];
for (const dir of WATCH_DIRS) {
  const abs = path.join(root, dir);
  if (!existsSync(abs)) {
    console.warn(`[watch-tests] "${dir}" does not exist, skipping.`);
    continue;
  }
  const watcher = watch(abs, { recursive: true }, (eventType, filename) => {
    const file = filename ? path.join(dir, filename.toString()) : dir;
    schedule(`${eventType} in ${file}`);
  });
  watcher.on("error", (err) => {
    console.error(`[watch-tests] watcher error on "${dir}": ${err.message}`);
  });
  watchers.push(watcher);
}

if (watchers.length === 0) {
  console.error("[watch-tests] nothing to watch (no src or test directory). Exiting.");
  process.exit(1);
}

console.log(
  `[watch-tests] watching ${WATCH_DIRS.filter((d) => existsSync(path.join(root, d))).join(", ")}. ` +
    "Each change reruns vitest; Ctrl+C to quit.",
);

// ---------------------------------------------------------------- shutdown
function shutdown() {
  if (shuttingDown) return;
  shuttingDown = true;
  clearTimeout(timer);
  for (const w of watchers) w.close();
  if (current) {
    current.cancelled = true;
    current.once("exit", () => process.exit(0));
    killTree(current);
    setTimeout(() => process.exit(0), 3000).unref();
  } else {
    process.exit(0);
  }
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
