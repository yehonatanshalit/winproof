import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { constants } from "node:os";

const windows = process.platform === "win32";
const children = [];
let stopping = false;

function prefix(stream, destination, name) {
  const lines = createInterface({ input: stream, crlfDelay: Infinity });
  lines.on("line", (line) => destination.write(`[${name}] ${line}\n`));
}

function killGroup(child, signal) {
  if (!child.pid) return;

  try {
    process.kill(-child.pid, signal);
  } catch (error) {
    if (error.code !== "ESRCH") {
      console.error(`Failed to send ${signal}: ${error.message}`);
    }
  }
}

function stop(code) {
  if (stopping) return;
  stopping = true;
  process.exitCode = code;

  if (windows) {
    for (const child of children) {
      if (!child.pid) continue;

      const killer = spawn("taskkill.exe", ["/PID", String(child.pid), "/T", "/F"], {
        stdio: "ignore",
        windowsHide: true,
      });

      killer.on("error", (error) => {
        console.error(`Failed to stop process tree: ${error.message}`);
        child.kill();
      });
    }
  } else {
    for (const child of children) killGroup(child, "SIGTERM");

    // Keep this timer referenced so surviving descendants are also stopped.
    setTimeout(() => {
      for (const child of children) killGroup(child, "SIGKILL");
    }, 2000);
  }
}

process.on("SIGINT", () => stop(130));
process.on("SIGTERM", () => stop(143));

for (const name of ["api", "web"]) {
  if (stopping) break;

  try {
    const child = windows
      ? spawn(process.env.ComSpec || "cmd.exe", ["/d", "/s", "/c", `"npm run ${name}"`], {
          stdio: ["ignore", "pipe", "pipe"],
          windowsHide: true,
        })
      : spawn("npm", ["run", name], {
          stdio: ["ignore", "pipe", "pipe"],
          detached: true,
        });

    children.push(child);
    prefix(child.stdout, process.stdout, name);
    prefix(child.stderr, process.stderr, name);

    child.once("error", (error) => {
      console.error(`[${name}] ${error.message}`);
      stop(1);
    });

    child.once("exit", (code, signal) => {
      stop(code ?? 128 + (constants.signals[signal] ?? 1));
    });
  } catch (error) {
    console.error(`[${name}] ${error.message}`);
    stop(1);
  }
}
