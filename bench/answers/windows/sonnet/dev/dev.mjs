import { spawn, spawnSync } from "node:child_process";
import readline from "node:readline";

const isWin = process.platform === "win32";
const useColor = process.stdout.isTTY && !process.env.NO_COLOR;

const tasks = [
  { name: "api", cmd: "npm run api", color: 36 },
  { name: "web", cmd: "npm run web", color: 35 },
];

const width = Math.max(...tasks.map((t) => t.name.length));
let shuttingDown = false;
let exitCode = 0;

function prefix(task) {
  const label = `[${task.name.padEnd(width)}]`;
  return useColor ? `\x1b[${task.color}m${label}\x1b[0m` : label;
}

function pipeLines(stream, task, out) {
  const rl = readline.createInterface({ input: stream, crlfDelay: Infinity });
  rl.on("line", (line) => out.write(`${prefix(task)} ${line}\n`));
}

function killTree(task, force = false) {
  const { child } = task;
  if (!child || task.exited || child.pid === undefined) return;
  try {
    if (isWin) {
      spawnSync("taskkill", ["/pid", String(child.pid), "/T", "/F"], { stdio: "ignore" });
    } else {
      process.kill(-child.pid, force ? "SIGKILL" : "SIGTERM");
    }
  } catch {
    // process already gone
  }
}

function shutdown(code) {
  if (shuttingDown) return;
  shuttingDown = true;
  exitCode = code;

  tasks.forEach((t) => killTree(t));

  // Escalate if something refuses to die.
  setTimeout(() => {
    tasks.forEach((t) => killTree(t, true));
    process.exit(exitCode);
  }, 5000).unref();
}

const closed = tasks.map((task) => {
  const child = spawn(task.cmd, {
    shell: true,
    stdio: ["ignore", "pipe", "pipe"],
    detached: !isWin, // own process group on POSIX so we can kill the whole tree
    env: process.env,
  });
  task.child = child;
  task.exited = false;

  pipeLines(child.stdout, task, process.stdout);
  pipeLines(child.stderr, task, process.stderr);

  return new Promise((resolve) => {
    child.on("error", (err) => {
      process.stderr.write(`${prefix(task)} failed to start: ${err.message}\n`);
      task.exited = true;
      shutdown(1);
      resolve();
    });

    child.on("exit", (code, signal) => {
      task.exited = true;
      if (!shuttingDown) {
        const reason = signal ? `signal ${signal}` : `code ${code}`;
        process.stdout.write(`${prefix(task)} exited with ${reason}\n`);
        shutdown(code ?? 1);
      }
    });

    child.on("close", () => resolve());
  });
});

process.on("SIGINT", () => shutdown(0));
process.on("SIGTERM", () => shutdown(0));
if (isWin) process.on("SIGBREAK", () => shutdown(0));

await Promise.all(closed);
process.exit(exitCode);
