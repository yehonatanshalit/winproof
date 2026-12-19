import { spawn, spawnSync } from "node:child_process";
import { watch, existsSync } from "node:fs";
import { join } from "node:path";

const WATCH_DIRS = ["src", "test"];
const DEBOUNCE_MS = 100;
const IS_WINDOWS = process.platform === "win32";

let current = null; // { id, child, done }
let runCount = 0;
let debounceTimer = null;
const pending = new Set();
let queue = Promise.resolve();

const log = (msg) => console.log(`[watch-tests] ${msg}`);

function killRun(run) {
  if (IS_WINDOWS) {
    spawnSync("taskkill", ["/pid", String(run.child.pid), "/T", "/F"], { stdio: "ignore" });
  } else {
    try {
      process.kill(-run.child.pid, "SIGTERM");
    } catch {
      // Process group already exited.
    }
  }
}

async function stopCurrent() {
  if (!current) return;
  log(`stopping run #${current.id}`);
  killRun(current);
  await current.done;
}

function startRun(changed) {
  const id = ++runCount;
  log(`running vitest (run #${id}) after change: ${changed}`);

  const child = spawn("npx vitest run", {
    shell: true,
    stdio: "inherit",
    detached: !IS_WINDOWS,
  });

  const run = { id, child, done: null };
  run.done = new Promise((resolve) => {
    child.on("error", (err) => {
      log(`failed to start vitest: ${err.message}`);
      if (current === run) current = null;
      resolve();
    });
    child.on("exit", (code, signal) => {
      if (current === run) current = null;
      log(`run #${id} ended (${signal ?? `exit code ${code}`})`);
      resolve();
    });
  });

  current = run;
}

// Runs are serialized so a stop always finishes before the next start.
function restart(changed) {
  queue = queue
    .then(async () => {
      await stopCurrent();
      startRun(changed);
    })
    .catch((err) => log(`error: ${err.message}`));
}

function onChange(file) {
  pending.add(file);
  clearTimeout(debounceTimer);
  debounceTimer = setTimeout(() => {
    const changed = [...pending].join(", ");
    pending.clear();
    restart(changed);
  }, DEBOUNCE_MS);
}

for (const dir of WATCH_DIRS) {
  if (!existsSync(dir)) {
    log(`skipping missing directory: ${dir}`);
    continue;
  }
  watch(dir, { recursive: true }, (_event, filename) => {
    onChange(join(dir, filename ? filename.toString() : ""));
  });
  log(`watching ${dir}`);
}

process.on("SIGINT", async () => {
  clearTimeout(debounceTimer);
  await stopCurrent();
  process.exit(0);
});
