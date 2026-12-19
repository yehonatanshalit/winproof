import { spawn } from "node:child_process";
import { createInterface } from "node:readline";

const services = [];
let stopping = false;
let forceKillTimer;

function signalAll(signal) {
  for (const { child } of services) {
    if (!child.pid) continue;

    try {
      // Signal the entire process group, including npm's descendants.
      process.kill(-child.pid, signal);
    } catch (error) {
      if (error.code !== "ESRCH") {
        console.error(`[dev] ${signal}: ${error.message}`);
      }
    }
  }
}

function stop(exitCode) {
  if (stopping) return;
  stopping = true;
  process.exitCode = exitCode;

  signalAll("SIGTERM");

  // Keep this timer referenced so surviving descendants are also stopped.
  forceKillTimer = setTimeout(() => {
    signalAll("SIGKILL");
  }, 3000);
}

function handleSignal(signal) {
  if (stopping) {
    clearTimeout(forceKillTimer);
    signalAll("SIGKILL");
    return;
  }

  stop(signal === "SIGINT" ? 130 : 143);
}

process.on("SIGINT", handleSignal);
process.on("SIGTERM", handleSignal);

for (const name of ["api", "web"]) {
  const child = spawn("npm", ["run", name], {
    // On macOS and Linux, this gives each service its own process group.
    detached: true,
    stdio: ["ignore", "pipe", "pipe"],
    env: process.env,
  });

  services.push({ name, child });

  for (const [input, output] of [
    [child.stdout, process.stdout],
    [child.stderr, process.stderr],
  ]) {
    const lines = createInterface({ input, crlfDelay: Infinity });
    lines.on("line", (line) => output.write(`[${name}] ${line}\n`));
  }

  child.on("error", (error) => {
    console.error(`[${name}] Failed to start: ${error.message}`);
    stop(1);
  });

  child.on("exit", (code, signal) => {
    if (!stopping) {
      console.error(`[${name}] Exited ${signal ? `on ${signal}` : `with code ${code}`}`);
      stop(code ?? 1);
    }
  });
}
