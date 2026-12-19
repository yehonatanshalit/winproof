import { spawn } from "node:child_process";
import readline from "node:readline";

const isWindows = process.platform === "win32";
const scripts = ["api", "web"];
const children = new Map();
let shuttingDown = false;
let finalCode = 0;

function forward(stream, name, out) {
  const rl = readline.createInterface({ input: stream, crlfDelay: Infinity });
  rl.on("line", (line) => out.write(`[${name}] ${line}\n`));
}

function signalChild(child, signal) {
  if (child.exitCode !== null || child.signalCode !== null) return;
  try {
    if (isWindows) {
      child.kill(signal);
    } else {
      // Children run in their own process group, so this also reaches
      // grandchildren spawned by `npm run`.
      process.kill(-child.pid, signal);
    }
  } catch {
    // Already exited.
  }
}

function shutdown(code) {
  if (shuttingDown) return;
  shuttingDown = true;
  finalCode = code;

  for (const child of children.values()) signalChild(child, "SIGTERM");

  const force = setTimeout(() => {
    for (const child of children.values()) signalChild(child, "SIGKILL");
  }, 5000);
  force.unref();
}

function start(script) {
  const child = spawn("npm", ["run", script], {
    stdio: ["ignore", "pipe", "pipe"],
    shell: isWindows,
    detached: !isWindows,
    env: process.env,
  });

  children.set(script, child);
  forward(child.stdout, script, process.stdout);
  forward(child.stderr, script, process.stderr);

  child.on("error", (err) => {
    process.stderr.write(`[dev] failed to start ${script}: ${err.message}\n`);
    shutdown(1);
  });

  child.on("close", (code, signal) => {
    children.delete(script);

    if (!shuttingDown) {
      const reason = signal ? `signal ${signal}` : `code ${code}`;
      process.stderr.write(`[dev] ${script} exited (${reason}); stopping the others\n`);
      shutdown(code ?? 1);
    }

    if (children.size === 0) {
      process.exit(finalCode);
    }
  });
}

process.on("SIGINT", () => shutdown(130));
process.on("SIGTERM", () => shutdown(143));

for (const script of scripts) {
  start(script);
}
