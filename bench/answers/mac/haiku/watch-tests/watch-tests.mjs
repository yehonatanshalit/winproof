// watch-tests.mjs
// Watches src/ and test/ and reruns `vitest run` once per change.
// If a run is still going when a new change arrives, it is stopped first.
// Requires Node.js 22+ (recursive fs.watch works on macOS and Linux).

import { spawn } from "node:child_process";
import { watch, existsSync } from "node:fs";
import { join, resolve, relative, basename } from "node:path";

const isWindows = process.platform === "win32";
const root = process.cwd();
const watchDirs = ["src", "test"]
  .map((d) => resolve(root, d))
  .filter((d) => {
    if (existsSync(d)) return true;
    console.warn(`[watch-tests] skipping missing directory: ${relative(root, d)}`);
    return false;
  });

if (watchDirs.length === 0) {
  console.error("[watch-tests] neither src nor test exists; nothing to watch.");
  process.exit(1);
}

const npx = isWindows ? "npx.cmd" : "npx";
const vitestArgs = ["vitest", "run"];

let child = null;
let latestRunId = 0;

// Stops a running process (and its children) and resolves once it has exited.
function stopChild(proc) {
  if (!proc || proc.exitCode !== null || proc.signalCode !== null) {
    return Promise.resolve();
  }

  return new Promise((done) => {
    proc.once("exit", () => done());

    if (isWindows) {
      spawn("taskkill", ["/pid", String(proc.pid), "/T", "/F"], { stdio: "ignore" });
    } else {
      // Child was started detached, so its pid is a process group id.
      try {
        process.kill(-proc.pid, "SIGTERM");
      } catch {
        /* already gone */
      }
      const force = setTimeout(() => {
        try {
          process.kill(-proc.pid, "SIGKILL");
        } catch {
          /* already gone */
        }
      }, 2000);
      force.unref();
    }
  });
}

async function runTests(reason) {
  const runId = ++latestRunId;

  await stopChild(child);
  if (runId !== latestRunId) return; // a newer change arrived; let that run win

  console.log(`\n[watch-tests] ${reason} -> running vitest`);

  const proc = spawn(npx, vitestArgs, {
    cwd: root,
    stdio: "inherit",
    shell: isWindows,
    detached: !isWindows,
  });
  child = proc;

  proc.on("exit", (code, signal) => {
    if (child === proc) {
      child = null;
      const status = signal ? `signal ${signal}` : `exit code ${code}`;
      console.log(`[watch-tests] vitest finished (${status})`);
    }
  });

  proc.on("error", (err) => {
    console.error(`[watch-tests] failed to start vitest: ${err.message}`);
  });
}

function isIgnored(name) {
  // Skip editor swap/backup/temp files and hidden files.
  return name.startsWith(".") || name.endsWith("~") || name.endsWith(".swp");
}

for (const dir of watchDirs) {
  watch(dir, { recursive: true }, (eventType, filename) => {
    if (!filename) return;
    const name = basename(filename.toString());
    if (isIgnored(name)) return;

    const changed = relative(root, join(dir, filename.toString()));
    runTests(`changed ${changed}`).catch((err) => {
      console.error(`[watch-tests] ${err.message}`);
    });
  });
}

console.log(`[watch-tests] watching ${watchDirs.map((d) => relative(root, d)).join(", ")} (Ctrl+C to quit)`);

async function shutdown() {
  latestRunId++;
  await stopChild(child);
  process.exit(0);
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
