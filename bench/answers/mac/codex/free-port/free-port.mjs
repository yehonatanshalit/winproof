#!/usr/bin/env node
// Node.js 22, macOS/Linux. Usage: node free-port.mjs <TCP-port>
// Requires lsof, or ss on Linux. Run with sufficient process permissions.

import { spawnSync } from "node:child_process";
import { setTimeout as sleep } from "node:timers/promises";

function run(command, args) {
  const result = spawnSync(command, args, {
    encoding: "utf8",
    timeout: 10_000,
    maxBuffer: 4 * 1024 * 1024,
  });

  if (result.error?.code === "ENOENT") return null;
  if (result.error) throw result.error;
  if (result.signal) {
    throw new Error(`${command} terminated by ${result.signal}`);
  }
  return result;
}

function listeners(port) {
  const result = run("lsof", ["-nP", "-a", "-t", `-iTCP:${port}`, "-sTCP:LISTEN"]);

  if (result) {
    if (result.stderr.trim()) {
      throw new Error(`lsof: ${result.stderr.trim()}`);
    }
    if (result.status === 1 && !result.stdout.trim()) return [];
    if (result.status !== 0) {
      throw new Error(`lsof exited with status ${result.status}`);
    }

    return [...new Set(result.stdout.trim().split(/\s+/).map(Number))];
  }

  if (process.platform !== "linux") {
    throw new Error("lsof is required on macOS.");
  }

  const fallback = run("ss", ["-H", "-ltnp", `sport = :${port}`]);
  if (!fallback) {
    throw new Error("Install lsof or iproute2 (which provides ss).");
  }
  if (fallback.status !== 0 || fallback.stderr.trim()) {
    throw new Error(`ss failed: ${fallback.stderr.trim() || fallback.status}`);
  }

  const pids = new Set();
  for (const line of fallback.stdout.split("\n").filter((line) => line.trim())) {
    const matches = [...line.matchAll(/\bpid=(\d+)/g)];
    if (!matches.length) {
      throw new Error(`Port ${port} has a listener whose PID is hidden. ` + "Rerun with sufficient privileges.");
    }
    for (const match of matches) pids.add(Number(match[1]));
  }
  return [...pids];
}

function signal(pid, name) {
  try {
    process.kill(pid, name);
    return true;
  } catch (error) {
    if (error.code === "ESRCH") return false;
    throw new Error(`Cannot send ${name} to PID ${pid}: ${error.message}`);
  }
}

async function main() {
  const args = process.argv.slice(2);
  if (args.length !== 1 || !/^[0-9]+$/.test(args[0]) || Number(args[0]) < 1 || Number(args[0]) > 65535) {
    throw new Error("Usage: node free-port.mjs <TCP-port: 1–65535>");
  }

  if (!["darwin", "linux"].includes(process.platform)) {
    throw new Error("Only macOS and Linux are supported.");
  }

  const port = Number(args[0]);
  const pids = listeners(port);

  for (const pid of pids) {
    if (!Number.isSafeInteger(pid) || pid <= 1 || pid === process.pid) {
      throw new Error(`Refusing to signal unsafe PID: ${pid}`);
    }
  }

  if (!pids.length) {
    console.log(`No visible TCP listeners on port ${port}.`);
    return;
  }

  const failures = [];
  await Promise.all(
    pids.map(async (pid) => {
      try {
        if (!signal(pid, "SIGTERM")) return;

        const deadline = Date.now() + 2000;
        while (Date.now() < deadline) {
          await sleep(100);
          if (!signal(pid, 0)) return;
        }

        signal(pid, "SIGKILL");
      } catch (error) {
        failures.push(error.message);
      }
    }),
  );

  // Allow time for socket teardown; report supervised processes that restart.
  let remaining = [];
  for (let attempt = 0; attempt < 20; attempt++) {
    await sleep(100);
    remaining = listeners(port);
    if (!remaining.length) break;
  }

  if (remaining.length) {
    failures.push(
      `Port ${port} still has listeners: ${remaining.join(", ")}. ` + "A supervisor may be restarting them.",
    );
  }
  if (failures.length) throw new Error(failures.join("\n"));

  console.log(`Stopped TCP listeners on port ${port}: ${pids.join(", ")}.`);
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
