#!/usr/bin/env node
// Node.js 22 on macOS/Linux. Run from the project root.
import { watch } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { spawn } from "node:child_process";
import { pathToFileURL } from "node:url";

const root = process.cwd();
const require = createRequire(pathToFileURL(join(root, "package.json")));
const vitest = join(dirname(require.resolve("vitest/package.json")), "vitest.mjs");
const watchers = [];

let current = null;
let queue = Promise.resolve();
let shuttingDown = false;
let shutdownPromise;

function signalGroup(pid, signal) {
  if (!pid) return;
  try {
    // Each run gets its own process group, including Vitest workers.
    process.kill(-pid, signal);
  } catch (error) {
    if (error.code !== "ESRCH") throw error;
  }
}

async function stopRun() {
  const run = current;
  if (!run) return;

  signalGroup(run.child.pid, "SIGTERM");

  let timer;
  try {
    await Promise.race([
      run.done,
      new Promise((resolve) => {
        timer = setTimeout(resolve, 1_000);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }

  // Also remove workers that survived the parent process.
  signalGroup(run.child.pid, "SIGKILL");
  await run.done;

  if (current === run) current = null;
}

function startRun(reason) {
  console.log(`\n[watch-tests] ${reason}`);

  const child = spawn(process.execPath, [vitest, "run", ...process.argv.slice(2)], {
    cwd: root,
    stdio: "inherit",
    detached: true,
    env: process.env,
  });

  const done = new Promise((resolve) => {
    child.once("error", (error) => {
      console.error("[watch-tests] Failed to start Vitest:", error.message);
      resolve();
    });
    child.once("close", resolve);
  });

  current = { child, done };
}

function requestRun(reason) {
  if (shuttingDown) return;

  // Preserve one restart per filesystem notification; do not debounce.
  queue = queue
    .then(async () => {
      if (shuttingDown) return;
      await stopRun();
      if (!shuttingDown) startRun(reason);
    })
    .catch((error) => {
      console.error("[watch-tests]", error);
      void shutdown(1);
    });
}

function shutdown(exitCode) {
  if (shutdownPromise) return shutdownPromise;

  shuttingDown = true;
  for (const watcher of watchers) watcher.close();

  shutdownPromise = (async () => {
    await queue;
    try {
      await stopRun();
    } catch (error) {
      console.error("[watch-tests] Cleanup failed:", error);
      exitCode = 1;
    }
    process.exitCode = exitCode;
  })();

  return shutdownPromise;
}

process.once("SIGINT", () => void shutdown(130));
process.once("SIGTERM", () => void shutdown(143));

try {
  for (const directory of ["src", "test"]) {
    const watcher = watch(resolve(root, directory), { recursive: true }, (event, filename) => {
      const path = filename ? `${directory}/${filename}` : directory;
      requestRun(`${event}: ${path}`);
    });

    watchers.push(watcher);
    watcher.on("error", (error) => {
      console.error(`[watch-tests] Cannot watch ${directory}:`, error.message);
      void shutdown(1);
    });
  }

  requestRun("Initial run");
} catch (error) {
  console.error("[watch-tests] Unable to watch src and test:", error.message);
  void shutdown(1);
}

// Filesystems may report multiple notifications for one save, or coalesce
// changes. fs.watch cannot guarantee one notification per logical edit.
