#!/usr/bin/env node
// watch-tests.mjs
// Watches ./src and ./test and reruns the project's vitest (single run) on every change.
// If a run is still in progress when a change arrives, it is stopped before the new run starts.
// Works on macOS, Linux and Windows (Node.js 22+, where fs.watch recursive is supported everywhere).

import { spawn } from "node:child_process";
import { existsSync, readFileSync, watch } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

const ROOT = process.cwd();
const WATCH_DIRS = ["src", "test"];
const DEBOUNCE_MS = 50; // coalesces the duplicate events a single save often produces
const KILL_TIMEOUT_MS = 3000;
const IGNORED = /(^|[\\/])(\.DS_Store|\.git|node_modules)([\\/]|$)|(~|\.sw[a-p]|\.tmp)$/;

const isWindows = process.platform === "win32";

/** Locate the project's own vitest entry point so we run exactly the installed version. */
function resolveVitestCommand() {
  try {
    const req = createRequire(path.join(ROOT, "package.json"));
    const pkgPath = req.resolve("vitest/package.json");
    const pkg = JSON.parse(readFileSync(pkgPath, "utf8"));
    const bin = typeof pkg.bin === "string" ? pkg.bin : pkg.bin?.vitest;
    if (bin) {
      return { cmd: process.execPath, args: [path.resolve(path.dirname(pkgPath), bin), "run"] };
    }
  } catch {
    // fall through
  }
  const local = path.join(ROOT, "node_modules", ".bin", isWindows ? "vitest.cmd" : "vitest");
  if (existsSync(local)) {
    return { cmd: local, args: ["run"], shell: isWindows };
  }
  console.error("[watch-tests] Could not find vitest. Is it installed in this project?");
  process.exit(1);
}

const vitest = resolveVitestCommand();

let child = null;
let generation = 0;
let debounceTimer = null;
let shuttingDown = false;

function killTree(proc, signal) {
  if (proc.exitCode !== null || proc.pid === undefined) return;
  if (isWindows) {
    spawn("taskkill", ["/pid", String(proc.pid), "/T", "/F"], { stdio: "ignore" });
    return;
  }
  try {
    process.kill(-proc.pid, signal); // whole process group (vitest workers included)
  } catch {
    try {
      proc.kill(signal);
    } catch {
      /* already gone */
    }
  }
}

function stopCurrent() {
  const proc = child;
  if (!proc || proc.exitCode !== null) return Promise.resolve();
  return new Promise((resolve) => {
    const force = setTimeout(() => killTree(proc, "SIGKILL"), KILL_TIMEOUT_MS);
    proc.once("exit", () => {
      clearTimeout(force);
      resolve();
    });
    killTree(proc, "SIGTERM");
  });
}

async function run(reason) {
  const id = ++generation;

  if (child && child.exitCode === null) {
    console.log("\n[watch-tests] Change detected, stopping the current run...");
    await stopCurrent();
  }
  if (id !== generation || shuttingDown) return; // a newer change superseded this one

  console.log(`\n[watch-tests] Running vitest (${reason})`);
  const proc = spawn(vitest.cmd, vitest.args, {
    cwd: ROOT,
    stdio: "inherit",
    shell: vitest.shell ?? false,
    detached: !isWindows, // own process group so we can kill the whole tree
    env: process.env,
  });
  child = proc;
  let killedByUs = false;
  const origKill = proc.kill.bind(proc);
  proc.kill = (...a) => {
    killedByUs = true;
    return origKill(...a);
  };

  proc.on("error", (err) => console.error("[watch-tests] Failed to start vitest:", err.message));
  proc.on("exit", (code, signal) => {
    if (child === proc) child = null;
    if (id !== generation || shuttingDown) return; // interrupted by a newer run
    if (signal && !killedByUs) {
      console.log(`[watch-tests] vitest terminated by ${signal}`);
    } else {
      console.log(`[watch-tests] vitest finished with exit code ${code}. Waiting for changes...`);
    }
  });
}

function onChange(dir, eventType, filename) {
  const name = filename ? filename.toString() : "";
  if (name && IGNORED.test(name)) return;
  const label = name ? path.join(dir, name) : dir;
  clearTimeout(debounceTimer);
  debounceTimer = setTimeout(() => {
    run(`${eventType}: ${label}`).catch((err) => console.error("[watch-tests]", err));
  }, DEBOUNCE_MS);
}

const watchers = [];
for (const dir of WATCH_DIRS) {
  const full = path.join(ROOT, dir);
  if (!existsSync(full)) {
    console.warn(`[watch-tests] Skipping "${dir}" (directory not found)`);
    continue;
  }
  const watcher = watch(full, { recursive: true }, (eventType, filename) => onChange(dir, eventType, filename));
  watcher.on("error", (err) => console.error(`[watch-tests] Watcher error in ${dir}:`, err.message));
  watchers.push(watcher);
}

if (watchers.length === 0) {
  console.error("[watch-tests] Nothing to watch.");
  process.exit(1);
}

console.log(`[watch-tests] Watching ${WATCH_DIRS.join(", ")} for changes. Press Ctrl+C to exit.`);

async function shutdown() {
  if (shuttingDown) return;
  shuttingDown = true;
  clearTimeout(debounceTimer);
  for (const w of watchers) w.close();
  await stopCurrent();
  process.exit(0);
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
