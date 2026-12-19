#!/usr/bin/env node
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = path.dirname(fileURLToPath(import.meta.url));

const steps = [
  {
    name: "tsc",
    script: path.join(projectRoot, "node_modules", "typescript", "bin", "tsc"),
    args: [],
  },
  {
    name: "vite build",
    script: path.join(projectRoot, "node_modules", "vite", "bin", "vite.js"),
    args: ["build"],
  },
];

function runStep(step) {
  return new Promise((resolve) => {
    if (!existsSync(step.script)) {
      console.error(`[build] ${step.name} not found at ${step.script}. Run "npm install" first.`);
      resolve(1);
      return;
    }

    console.log(`[build] running ${step.name}`);

    const child = spawn(process.execPath, [step.script, ...step.args], {
      cwd: projectRoot,
      stdio: "inherit",
    });

    child.on("error", (err) => {
      console.error(`[build] ${step.name} failed to start: ${err.message}`);
      resolve(1);
    });

    child.on("exit", (code, signal) => {
      if (signal) {
        console.error(`[build] ${step.name} was terminated by signal ${signal}`);
        resolve(1);
        return;
      }
      resolve(code ?? 1);
    });
  });
}

async function main() {
  for (const step of steps) {
    const code = await runStep(step);
    if (code !== 0) {
      console.error(`[build] ${step.name} failed with exit code ${code}`);
      process.exitCode = code;
      return;
    }
    console.log(`[build] ${step.name} succeeded`);
  }
  console.log("[build] all steps completed successfully");
}

main();
