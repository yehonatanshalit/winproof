#!/usr/bin/env node
// build.mjs: runs `tsc`, then `vite build`, using the project's own installed dependencies.
// Works the same on macOS, Linux and Windows. Requires Node.js 22+.

import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";

const root = import.meta.dirname;
const require = createRequire(path.join(root, "package.json"));

/** Locate a dependency's CLI entry file from the project's node_modules. */
function resolveBin(pkg, binName = pkg) {
  let pkgJsonPath;
  try {
    pkgJsonPath = require.resolve(`${pkg}/package.json`);
  } catch {
    throw new Error(`Cannot find "${pkg}". Is it installed? Run your package manager's install first.`);
  }
  const pkgJson = JSON.parse(readFileSync(pkgJsonPath, "utf8"));
  const bin = typeof pkgJson.bin === "string" ? pkgJson.bin : pkgJson.bin?.[binName];
  if (!bin) {
    throw new Error(`Package "${pkg}" does not expose a "${binName}" binary.`);
  }
  return path.resolve(path.dirname(pkgJsonPath), bin);
}

/** Run a Node-based CLI with inherited stdio; resolves with its exit code. */
function run(label, script, args = []) {
  return new Promise((resolve, reject) => {
    console.log(`\n> ${label}`);
    const child = spawn(process.execPath, [script, ...args], {
      cwd: root,
      stdio: "inherit",
      env: process.env,
    });
    child.on("error", reject);
    child.on("close", (code, signal) => {
      if (signal) {
        resolve(128 + (os.constants.signals[signal] ?? 1));
      } else {
        resolve(code ?? 1);
      }
    });
  });
}

const steps = [
  { label: "tsc", pkg: "typescript", bin: "tsc", args: [] },
  { label: "vite build", pkg: "vite", bin: "vite", args: ["build"] },
];

try {
  for (const step of steps) {
    const script = resolveBin(step.pkg, step.bin);
    const code = await run(step.label, script, step.args);
    if (code !== 0) {
      console.error(`\nBuild failed: "${step.label}" exited with code ${code}.`);
      process.exit(code);
    }
  }
  console.log("\nBuild succeeded.");
} catch (err) {
  console.error(`\nBuild failed: ${err.message}`);
  process.exit(1);
}
