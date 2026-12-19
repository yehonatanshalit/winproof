#!/usr/bin/env node
// build.mjs — runs `tsc` and then `vite build` using the project's own dependencies.
// Output is streamed live; the script stops at the first failure and exits with that step's exit code.

import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";

const projectRoot = import.meta.dirname;
const require = createRequire(path.join(projectRoot, "package.json"));

/** Resolve the JS entry file of a dependency's CLI from its package.json "bin" field. */
function resolveBin(pkgName, binName = pkgName) {
  let pkgJsonPath;
  try {
    pkgJsonPath = require.resolve(`${pkgName}/package.json`);
  } catch {
    throw new Error(`Cannot find "${pkgName}". Is it installed? Try running your package manager's install command.`);
  }
  const pkg = JSON.parse(readFileSync(pkgJsonPath, "utf8"));
  const bin = typeof pkg.bin === "string" ? pkg.bin : pkg.bin?.[binName];
  if (!bin) throw new Error(`Package "${pkgName}" does not expose a "${binName}" binary.`);
  return path.resolve(path.dirname(pkgJsonPath), bin);
}

/** Run a Node-based CLI with inherited stdio and resolve with its exit code. */
function run(label, scriptPath, args = []) {
  return new Promise((resolve) => {
    console.log(`\n> ${label}\n`);
    const child = spawn(process.execPath, [scriptPath, ...args], {
      cwd: projectRoot,
      stdio: "inherit",
      env: process.env,
    });

    child.on("error", (err) => {
      console.error(`Failed to start "${label}": ${err.message}`);
      resolve(1);
    });

    child.on("close", (code, signal) => {
      if (signal) {
        console.error(`"${label}" was terminated by signal ${signal}.`);
        resolve(128 + (os.constants.signals[signal] ?? 1));
      } else {
        resolve(code ?? 1);
      }
    });
  });
}

async function main() {
  const steps = [
    { label: "tsc", pkg: "typescript", bin: "tsc", args: [] },
    { label: "vite build", pkg: "vite", bin: "vite", args: ["build"] },
  ];

  for (const step of steps) {
    let script;
    try {
      script = resolveBin(step.pkg, step.bin);
    } catch (err) {
      console.error(err.message);
      return 1;
    }

    const code = await run(step.label, script, step.args);
    if (code !== 0) {
      console.error(`\n✖ "${step.label}" failed with exit code ${code}.`);
      return code;
    }
  }

  console.log("\n✔ Build completed successfully.");
  return 0;
}

process.exitCode = await main();
