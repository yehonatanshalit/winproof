#!/usr/bin/env node
import { watch } from "node:fs";
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";

const cwd = process.cwd();
const require = createRequire(pathToFileURL(join(cwd, "package.json")));
const vitest = join(dirname(require.resolve("vitest/package.json")), "vitest.mjs");
const windows = process.platform === "win32";

const watchers = [];
let current;
let queue = Promise.resolve();
let shuttingDown = false;

function startRun() {
  const child = spawn(process.execPath, [vitest, "run"], {
    cwd,
    stdio: "inherit",
    detached: !windows,
  });

  const run = { child, finished: false };

  run.done = new Promise((resolve) => {
    const finish = () => {
      run.finished = true;
      resolve();
    };

    child.once("exit", finish);
    child.once("error", (error) => {
      console.error(`Unable to start Vitest: ${error.message}`);
      finish();
      void shutdown(1);
    });
  });

  current = run;
}

function signalGroup(child, signal) {
  if (!child.pid) return;

  try {
    process.kill(-child.pid, signal);
  } catch (error) {
    if (error.code !== "ESRCH") throw error;
  }
}

async function stopRun() {
  const run = current;
  current = undefined;
  if (!run) return;

  const { child } = run;

  if (windows) {
    if (run.finished || !child.pid) return;

    // Windows has no process-group signals; terminate the entire test tree.
    await new Promise((resolve, reject) => {
      const killer = spawn("taskkill.exe", ["/PID", String(child.pid), "/T", "/F"], {
        stdio: "ignore",
        windowsHide: true,
      });

      killer.once("error", reject);
      killer.once("exit", (code) => {
        if (code === 0 || run.finished) resolve();
        else reject(new Error(`taskkill failed with exit code ${code}`));
      });
    });

    await run.done;
    return;
  }

  signalGroup(child, "SIGTERM");

  let timer;
  try {
    await Promise.race([
      run.done,
      new Promise((resolve) => {
        timer = setTimeout(resolve, 1500);
      }),
    ]);
  } finally {
    clearTimeout(timer);
    // Also clean up any workers left behind by the parent process.
    signalGroup(child, "SIGKILL");
  }

  await run.done;
}

function requestRun() {
  if (shuttingDown) return;

  // Serialize restarts so runs never overlap. Each watch event requests a run.
  queue = queue
    .then(async () => {
      if (shuttingDown) return;
      await stopRun();
      if (!shuttingDown) startRun();
    })
    .catch((error) => {
      console.error(error);
      void shutdown(1);
    });
}

async function shutdown(code) {
  if (shuttingDown) return;
  shuttingDown = true;

  for (const watcher of watchers) watcher.close();

  try {
    await queue;
    await stopRun();
  } catch (error) {
    console.error(error);
    code = 1;
  }

  process.exitCode = code;
}

process.once("SIGINT", () => void shutdown(130));
process.once("SIGTERM", () => void shutdown(143));

try {
  for (const directory of ["src", "test"]) {
    const watcher = watch(join(cwd, directory), { recursive: true }, requestRun);
    watchers.push(watcher);
    watcher.on("error", (error) => {
      console.error(`Watcher error in ${directory}: ${error.message}`);
      void shutdown(1);
    });
  }

  requestRun();
} catch (error) {
  console.error(`Unable to watch src and test: ${error.message}`);
  void shutdown(1);
}
