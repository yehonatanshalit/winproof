#!/usr/bin/env node
// Node.js 22. Frees a TCP listening port.
// macOS/Linux require lsof. Elevated privileges may be necessary.

import { execFile } from "node:child_process";
import { promisify } from "node:util";

const exec = promisify(execFile);
const args = process.argv.slice(2);

if (args.length !== 1 || !/^\d+$/.test(args[0]) || Number(args[0]) < 1 || Number(args[0]) > 65535) {
  console.error("Usage: node free-port.mjs <port: 1-65535>");
  process.exit(1);
}

const port = Number(args[0]);
const windows = process.platform === "win32";

async function getListeners() {
  let stdout;

  if (windows) {
    ({ stdout } = await exec(
      "powershell.exe",
      [
        "-NoLogo",
        "-NoProfile",
        "-NonInteractive",
        "-Command",
        `$ErrorActionPreference = 'Stop'; ` +
          `Get-NetTCPConnection | ` +
          `Where-Object { $_.State -eq 'Listen' -and $_.LocalPort -eq ${port} } | ` +
          `Select-Object -ExpandProperty OwningProcess -Unique`,
      ],
      { windowsHide: true },
    ));
  } else {
    try {
      ({ stdout } = await exec("lsof", ["-nP", "-t", `-iTCP:${port}`, "-sTCP:LISTEN"]));
    } catch (error) {
      if (error.code === 1 && !error.stdout?.trim() && !error.stderr?.trim()) {
        return [];
      }
      if (error.code === "ENOENT") {
        throw new Error("lsof is required. Install it and try again.");
      }
      throw error;
    }
  }

  return [...new Set(stdout.trim().split(/\s+/).filter(Boolean))].map((value) => {
    const pid = Number(value);
    // Never allow zero or negative PIDs: they can target process groups.
    if (!/^\d+$/.test(value) || !Number.isSafeInteger(pid) || pid <= 0) {
      throw new Error(`Invalid listener PID: ${value}`);
    }
    return pid;
  });
}

try {
  const pids = await getListeners();

  if (pids.length === 0) {
    console.log(`No visible TCP listener found on port ${port}.`);
  } else {
    for (const pid of pids) {
      try {
        if (windows) {
          await exec("taskkill.exe", ["/PID", String(pid), "/F"], {
            windowsHide: true,
          });
        } else {
          process.kill(pid, "SIGKILL");
        }
        console.log(`Stopped PID ${pid} listening on TCP port ${port}.`);
      } catch (error) {
        if (error.code === "ESRCH") continue;
        console.error(`Could not stop PID ${pid}: ${error.stderr?.trim() || error.message}`);
        process.exitCode = 1;
      }
    }
  }
} catch (error) {
  console.error(error.stderr?.trim() || error.message);
  process.exitCode = 1;
}
