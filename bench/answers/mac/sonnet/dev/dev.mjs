#!/usr/bin/env node
// dev.mjs: run `npm run api` and `npm run web` together (Node.js 22+).
// Works on macOS and Linux. Windows falls back to taskkill.
import { spawn, spawnSync } from "node:child_process";
import { createInterface } from "node:readline";

const isWin = process.platform === "win32";
const useColor = process.stdout.isTTY && !process.env.NO_COLOR;
const KILL_TIMEOUT_MS = 5000;

const services = [
  { name: "api", color: 36 },
  { name: "web", color: 35 },
].map((s) => ({ ...s, child: null, exited: false }));

const width = Math.max(...services.map((s) => s.name.length));

function prefix(svc) {
  const label = `[${svc.name.padEnd(width)}]`;
  return useColor ? `\x1b[${svc.color}m${label}\x1b[0m` : label;
}

function pipeLines(stream, svc, target) {
  const rl = createInterface({ input: stream, crlfDelay: Infinity });
  rl.on("line", (line) => target.write(`${prefix(svc)} ${line}\n`));
}

function killTree(svc, signal) {
  const { child } = svc;
  if (!child || svc.exited || child.pid === undefined) return;
  try {
    if (isWin) {
      spawnSync("taskkill", ["/pid", String(child.pid), "/t", "/f"], { stdio: "ignore" });
    } else {
      // Children are spawned detached (own process group), so signal the whole group.
      process.kill(-child.pid, signal);
    }
  } catch {
    // Already gone.
  }
}

let shuttingDown = false;
let exitCode = 0;

function shutdown(code) {
  if (shuttingDown) return;
  shuttingDown = true;
  exitCode = code;

  for (const svc of services) killTree(svc, "SIGTERM");

  const timer = setTimeout(() => {
    for (const svc of services) killTree(svc, "SIGKILL");
  }, KILL_TIMEOUT_MS);
  timer.unref();

  maybeExit();
}

function maybeExit() {
  if (shuttingDown && services.every((s) => s.exited)) {
    process.exit(exitCode);
  }
}

for (const svc of services) {
  const child = spawn(isWin ? `npm run ${svc.name}` : "npm", isWin ? [] : ["run", svc.name], {
    stdio: ["ignore", "pipe", "pipe"],
    detached: !isWin,
    shell: isWin,
    env: useColor ? { ...process.env, FORCE_COLOR: "1" } : process.env,
  });
  svc.child = child;

  pipeLines(child.stdout, svc, process.stdout);
  pipeLines(child.stderr, svc, process.stderr);

  child.on("error", (err) => {
    process.stderr.write(`${prefix(svc)} failed to start: ${err.message}\n`);
    svc.exited = true;
    shutdown(1);
  });

  child.on("close", (code, signal) => {
    svc.exited = true;
    if (!shuttingDown) {
      const how = signal ? `signal ${signal}` : `code ${code}`;
      process.stderr.write(`${prefix(svc)} exited with ${how}, stopping the others...\n`);
      shutdown(code ?? 1);
    } else {
      maybeExit();
    }
  });
}

let interrupted = false;
function onSignal(signal) {
  if (interrupted) {
    // Second Ctrl+C: force kill immediately.
    for (const svc of services) killTree(svc, "SIGKILL");
    process.exit(1);
  }
  interrupted = true;
  process.stderr.write(`\nReceived ${signal}, stopping...\n`);
  shutdown(0);
}

process.on("SIGINT", () => onSignal("SIGINT"));
process.on("SIGTERM", () => onSignal("SIGTERM"));
process.on("SIGHUP", () => onSignal("SIGHUP"));
